using Altinn.Broker.API.AltinnPlatformAuth;
using Altinn.Broker.API.AltinnPlatformAuth.Options;

using Microsoft.AspNetCore.Http;

using Xunit;

namespace Altinn.Broker.Tests;

public class PlatformSessionCookieTests
{
    [Fact]
    public void Delete_ExpiresHostCookieAndAltinnParentDomains()
    {
        var context = new DefaultHttpContext();
        context.Request.Host = new HostString("ab.tt02.altinn.no");

        PlatformSessionCookie.Delete(context.Response, context.Request, new AltinnPlatformAuthSettings
        {
            JwtCookieName = "AltinnStudioRuntime",
            CookieDomain = ".tt02.altinn.no"
        });

        var setCookie = context.Response.Headers.SetCookie.ToString();
        Assert.Contains("AltinnStudioRuntime=", setCookie, StringComparison.Ordinal);
        Assert.Contains("domain=.tt02.altinn.no", setCookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("domain=.altinn.no", setCookie, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("domain=.no", setCookie, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Delete_OnLocalhost_ExpiresOnlyTheHostCookie()
    {
        var context = new DefaultHttpContext();
        context.Request.Host = new HostString("localhost");

        PlatformSessionCookie.Delete(context.Response, context.Request, new AltinnPlatformAuthSettings
        {
            JwtCookieName = "AltinnStudioRuntime"
        });

        var setCookie = context.Response.Headers.SetCookie.ToString();
        Assert.Contains("AltinnStudioRuntime=", setCookie, StringComparison.Ordinal);
        Assert.DoesNotContain("domain=", setCookie, StringComparison.OrdinalIgnoreCase);
    }
}
