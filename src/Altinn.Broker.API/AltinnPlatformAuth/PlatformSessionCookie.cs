using Altinn.Broker.API.AltinnPlatformAuth.Options;
using Altinn.Broker.API.Configuration;

namespace Altinn.Broker.API.AltinnPlatformAuth;

/// <summary>
/// Clears the shared Altinn runtime JWT cookie. BrokerBox logout only signs out its own
/// session cookie; this cookie is set for the Altinn domain and would otherwise keep
/// <c>/authentication/me</c> authenticated after the ID-Porten session is gone.
/// </summary>
internal static class PlatformSessionCookie
{
    public static void Delete(HttpResponse response, HttpRequest request, AltinnPlatformAuthSettings settings)
    {
        if (string.IsNullOrWhiteSpace(settings.JwtCookieName))
        {
            return;
        }

        foreach (var domain in DomainsToClear(request, settings.CookieDomain))
        {
            var options = new CookieOptions
            {
                Path = "/",
                Secure = true,
                HttpOnly = true,
                SameSite = AuthCookieDefaults.SameSite
            };
            if (!string.IsNullOrWhiteSpace(domain))
            {
                options.Domain = domain;
            }

            response.Cookies.Delete(settings.JwtCookieName, options);
        }
    }

    /// <summary>
    /// Host-only, the configured domain, and parent <c>altinn.no</c> domains of the request host.
    /// The Domain attribute is not sent back on the request, so a cookie set by Arbeidsflate on
    /// <c>.tt02.altinn.no</c> has to be expired under that same domain.
    /// </summary>
    private static IEnumerable<string?> DomainsToClear(HttpRequest request, string? configuredDomain)
    {
        var domains = new HashSet<string?>(StringComparer.OrdinalIgnoreCase) { null };
        if (!string.IsNullOrWhiteSpace(configuredDomain))
        {
            domains.Add(configuredDomain);
        }

        var labels = request.Host.Host.Split('.', StringSplitOptions.RemoveEmptyEntries);
        for (var skip = 1; skip <= labels.Length - 2; skip++)
        {
            var parent = string.Join('.', labels[skip..]);
            if (parent.Equals("altinn.no", StringComparison.OrdinalIgnoreCase)
                || parent.EndsWith(".altinn.no", StringComparison.OrdinalIgnoreCase))
            {
                domains.Add("." + parent);
            }
        }

        return domains;
    }
}
