using Altinn.Broker.API.Configuration;
using Altinn.Broker.API.IdPortenDirectAuth.Options;
using Altinn.Broker.Common;
using Altinn.Broker.Integrations.Altinn;

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Options;
using Microsoft.Identity.Web;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

using StackExchange.Redis;

namespace Altinn.Broker.API.IdPortenDirectAuth;

public static class DependencyInjection
{
    public static AuthenticationBuilder AddIdPortenDirectAuth(
        this AuthenticationBuilder builder,
        IConfiguration configuration)
    {
        var services = builder.Services;
        services.Configure<IdPortenDirectAuthSettings>(configuration.GetSection(nameof(IdPortenDirectAuthSettings)));

        var settings = configuration.GetSection(nameof(IdPortenDirectAuthSettings)).Get<IdPortenDirectAuthSettings>()
            ?? new IdPortenDirectAuthSettings();

        services.AddHttpClient<IAltinnTokenExchangeService, AltinnTokenExchangeService>();
        services.AddHttpClient(IdPortenTokenRefreshService.HttpClientName, client =>
            client.Timeout = TimeSpan.FromSeconds(10));
        services.AddSingleton<IConfigurationManager<OpenIdConnectConfiguration>>(sp =>
        {
            var idPortenDirectAuthSettings = sp.GetRequiredService<IOptions<IdPortenDirectAuthSettings>>().Value;
            var metadataAddress = $"{idPortenDirectAuthSettings.Authority.TrimEnd('/')}/.well-known/openid-configuration";
            return new ConfigurationManager<OpenIdConnectConfiguration>(
                metadataAddress,
                new OpenIdConnectConfigurationRetriever(),
                new HttpDocumentRetriever { RequireHttps = true });
        });
        services.AddSingleton<IOidcLogoutTokenValidator, OidcLogoutTokenValidator>();
        services.AddSingleton<IOidcBackChannelLogoutSessionStore, OidcBackChannelLogoutSessionStore>();
        services.AddSingleton<IIdPortenTokenRefreshService>(sp => new IdPortenTokenRefreshService(
            sp.GetRequiredService<IHttpClientFactory>(),
            sp.GetRequiredService<IOptions<IdPortenDirectAuthSettings>>(),
            sp.GetRequiredService<IConfigurationManager<OpenIdConnectConfiguration>>(),
            sp.GetRequiredService<IDistributedCache>(),
            sp.GetRequiredService<ILogger<IdPortenTokenRefreshService>>(),
            sp.GetService<IConnectionMultiplexer>()));
        services.AddScoped<AltinnTokenCookieEvents>();

        builder
            .AddCookie(AuthorizationConstants.EndUserCookie, options =>
            {
                options.Cookie.Name = settings.CookieName;
                options.Cookie.HttpOnly = true;
                options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
                options.Cookie.SameSite = AuthCookieDefaults.SameSite;
                options.ExpireTimeSpan = TimeSpan.FromMinutes(IdPortenDirectAuthDefaults.CookieLifetimeMinutes);
                options.SlidingExpiration = true;
                options.EventsType = typeof(AltinnTokenCookieEvents);
            })
            .AddOpenIdConnect(OpenIdConnectDefaults.AuthenticationScheme, options =>
            {
                options.Authority = settings.Authority;
                options.ClientId = settings.ClientId;
                options.ClientSecret = settings.ClientSecret;
                options.ResponseType = OpenIdConnectResponseType.Code;
                options.CallbackPath = IdPortenDirectAuthDefaults.CallbackPath;
                options.SignInScheme = AuthorizationConstants.EndUserCookie;
                // Sign-out reads id_token from this scheme. Without it, ID-Porten has no
                // id_token_hint and leaves the user on its logout page.
                options.SignOutScheme = AuthorizationConstants.EndUserCookie;
                options.SaveTokens = false;
                options.GetClaimsFromUserInfoEndpoint = false;
                options.MapInboundClaims = false;
                options.TokenValidationParameters.NameClaimType = "sub";

                foreach (var scope in settings.Scopes)
                {
                    options.Scope.Add(scope);
                }

                options.Events = new OpenIdConnectEvents
                {
                    OnRedirectToIdentityProvider = context =>
                    {
                        if (!string.IsNullOrWhiteSpace(settings.SpaBaseUrl))
                        {
                            context.ProtocolMessage.RedirectUri = settings.OidcCallbackUrl;
                        }

                        return Task.CompletedTask;
                    },
                    OnRedirectToIdentityProviderForSignOut = context =>
                    {
                        // ID-Porten only redirects back when id_token_hint or client_id is present
                        // and post_logout_redirect_uri is pre-registered. Without either, the user
                        // stays on ID-Porten's logout page.
                        context.ProtocolMessage.ClientId = settings.ClientId;
                        if (!string.IsNullOrWhiteSpace(settings.SpaBaseUrl))
                        {
                            context.ProtocolMessage.PostLogoutRedirectUri =
                                settings.BuildSpaUrl(IdPortenDirectAuthDefaults.PostLogoutRedirectUri);
                        }

                        return Task.CompletedTask;
                    },
                    OnTokenValidated = async context =>
                    {
                        var tokenExchange = context.HttpContext.RequestServices.GetRequiredService<IAltinnTokenExchangeService>();
                        var accessToken = context.TokenEndpointResponse?.AccessToken;
                        if (string.IsNullOrEmpty(accessToken))
                        {
                            context.Fail("No access token received from ID-Porten");
                            return;
                        }

                        var requiredAcr = IdPortenDirectAuthDefaults.RequiredAcr;
                        var acr = context.Principal?.FindFirst(ClaimConstants.UserFlow)?.Value
                            ?? context.Principal?.FindFirst("acr")?.Value;
                        if (!string.IsNullOrEmpty(requiredAcr) && !IdPortenAuthenticationLevel.IsSufficient(acr, requiredAcr))
                        {
                            context.Fail($"Insufficient authentication level. Required at least: {requiredAcr}, got: {acr}");
                            return;
                        }

                        var altinnToken = await tokenExchange.ExchangeIdPortenToken(accessToken);
                        if (string.IsNullOrEmpty(altinnToken))
                        {
                            context.Fail("Altinn token exchange failed");
                            return;
                        }

                        var sid = context.Principal?.FindFirst("sid")?.Value;
                        var sub = context.Principal?.FindFirst("sub")?.Value;
                        if (!string.IsNullOrEmpty(sid))
                        {
                            context.Properties!.Items[OidcSessionKeys.Sid] = sid;
                        }
                        if (!string.IsNullOrEmpty(sub))
                        {
                            context.Properties!.Items[OidcSessionKeys.Sub] = sub;
                        }

                        var idPortenIdentity = IdPortenPrincipalClaims.CreateIdentity(
                            context.Principal!,
                            context.SecurityToken.Issuer);

                        var refreshToken = context.TokenEndpointResponse?.RefreshToken ?? string.Empty;
                        if (string.IsNullOrEmpty(refreshToken))
                        {
                            context.HttpContext.RequestServices
                                .GetRequiredService<ILoggerFactory>()
                                .CreateLogger(typeof(DependencyInjection))
                                .LogWarning(
                                    "ID-Porten returned no refresh token. The session cannot be renewed and the user " +
                                    "will be sent through login again once the Altinn token expires. Check that the " +
                                    "client is registered with refresh_token as an allowed grant type, and that " +
                                    "refresh_token_lifetime outlives the Altinn token.");
                        }

                        OidcSessionTokens.Store(
                            context.Properties!,
                            altinnToken,
                            refreshToken,
                            context.TokenEndpointResponse?.IdToken);

                        var handler = new System.IdentityModel.Tokens.Jwt.JwtSecurityTokenHandler();
                        var altinnJwt = handler.ReadJwtToken(altinnToken);
                        var identity = new System.Security.Claims.ClaimsIdentity(
                            altinnJwt.Claims,
                            AuthorizationConstants.EndUserCookie,
                            System.Security.Claims.ClaimTypes.Name,
                            System.Security.Claims.ClaimTypes.Role);
                        context.Principal = new System.Security.Claims.ClaimsPrincipal(
                            [identity, idPortenIdentity]);
                    }
                };
            });

        return builder;
    }
}
