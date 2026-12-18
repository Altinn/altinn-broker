using Microsoft.AspNetCore.Authentication;

namespace Altinn.Broker.API.IdPortenDirectAuth;

/// <summary>
/// Writes the session tokens kept in the auth cookie. Replacing the token list drops any name
/// that is not written again, so every refresh keeps the ID token used as <c>id_token_hint</c>.
/// </summary>
internal static class OidcSessionTokens
{
    public static void Store(AuthenticationProperties properties, string? altinnToken, string? refreshToken, string? idToken = null)
    {
        idToken ??= properties.GetTokenValue(OidcSessionKeys.IdToken);

        var tokens = new List<AuthenticationToken>();
        if (!string.IsNullOrEmpty(altinnToken))
        {
            tokens.Add(new AuthenticationToken { Name = OidcSessionKeys.AltinnToken, Value = altinnToken });
        }

        if (!string.IsNullOrEmpty(refreshToken))
        {
            tokens.Add(new AuthenticationToken { Name = OidcSessionKeys.IdPortenRefreshToken, Value = refreshToken });
        }

        if (!string.IsNullOrEmpty(idToken))
        {
            tokens.Add(new AuthenticationToken { Name = OidcSessionKeys.IdToken, Value = idToken });
        }

        properties.StoreTokens(tokens);
    }
}
