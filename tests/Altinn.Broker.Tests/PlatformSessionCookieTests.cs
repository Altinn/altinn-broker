using System.Globalization;

using Altinn.Broker.API.AltinnPlatformAuth;
using Altinn.Broker.API.AltinnPlatformAuth.Options;

using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Primitives;

using Xunit;

namespace Altinn.Broker.Tests;

public class PlatformSessionCookieTests
{
    private const string CookieName = "AltinnStudioRuntime";

    [Fact]
    public void Delete_ExpiresHostCookieAndAltinnParentDomains()
    {
        var context = new DefaultHttpContext();
        context.Request.Host = new HostString("ab.tt02.altinn.no");

        PlatformSessionCookie.Delete(context.Response, context.Request, new AltinnPlatformAuthSettings
        {
            JwtCookieName = CookieName,
            CookieDomain = ".tt02.altinn.no"
        });

        var cookies = context.Response.Headers.SetCookie;
        AssertExpiredCookie(cookies, domain: null);
        AssertExpiredCookie(cookies, domain: ".tt02.altinn.no");
        AssertExpiredCookie(cookies, domain: ".altinn.no");
        Assert.Equal(3, cookies.Count);
        Assert.DoesNotContain(cookies, header => DomainOf(header) == ".no");
    }

    [Fact]
    public void Delete_OnLocalhost_ExpiresOnlyTheHostCookie()
    {
        var context = new DefaultHttpContext();
        context.Request.Host = new HostString("localhost");

        PlatformSessionCookie.Delete(context.Response, context.Request, new AltinnPlatformAuthSettings
        {
            JwtCookieName = CookieName
        });

        var cookies = context.Response.Headers.SetCookie;
        var header = Assert.Single(cookies);
        AssertExpiredCookie(header, domain: null);
    }

    private static void AssertExpiredCookie(StringValues cookies, string? domain)
    {
        var header = Assert.Single(cookies, candidate => DomainOf(candidate) == domain);
        AssertExpiredCookie(header!, domain);
    }

    private static void AssertExpiredCookie(string header, string? domain)
    {
        var parts = header.Split(';', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal(CookieName + "=", parts[0]);

        var attributes = parts.Skip(1)
            .Select(part => part.Split('=', 2))
            .ToDictionary(part => part[0], part => part.Length == 2 ? part[1] : string.Empty, StringComparer.OrdinalIgnoreCase);

        Assert.Equal("/", attributes["path"]);
        Assert.True(attributes.ContainsKey("expires"), "Set-Cookie is missing an expiration");
        var expires = DateTimeOffset.Parse(attributes["expires"], CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal);
        Assert.True(expires < DateTimeOffset.UtcNow);
        Assert.Equal(domain, DomainOf(header));
    }

    private static string? DomainOf(string? header)
    {
        if (string.IsNullOrEmpty(header))
        {
            return null;
        }

        foreach (var part in header.Split(';', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Skip(1))
        {
            var pieces = part.Split('=', 2);
            if (pieces[0].Equals("domain", StringComparison.OrdinalIgnoreCase))
            {
                return pieces.Length == 2 ? pieces[1] : string.Empty;
            }
        }

        return null;
    }
}
