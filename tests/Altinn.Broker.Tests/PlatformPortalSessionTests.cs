using Altinn.Broker.API.AltinnPlatformAuth;

using Xunit;

namespace Altinn.Broker.Tests;

public class PlatformPortalSessionTests
{
    private const string Tt02Gateway = "https://platform.tt02.altinn.no/";

    [Fact]
    public void AuthenticationRedirect_OnTt02_PointsAtPlatformWithTheSpaAsGoTo()
    {
        var redirect = PlatformPortalSession.AuthenticationRedirect(
            Tt02Gateway,
            "https://ab.tt02.altinn.no/files");

        Assert.Equal(
            "https://platform.tt02.altinn.no/authentication/api/v1/authentication?goTo=https%3A%2F%2Fab.tt02.altinn.no%2Ffiles",
            redirect);
    }

    [Fact]
    public void AuthenticationRedirect_OnLocalhost_ReturnsNull()
    {
        Assert.Null(PlatformPortalSession.AuthenticationRedirect(
            Tt02Gateway,
            "https://localhost:5173/"));
    }

    [Fact]
    public void AuthenticationRedirect_RejectsAForeignHost()
    {
        Assert.Null(PlatformPortalSession.AuthenticationRedirect(
            Tt02Gateway,
            "https://example.com/"));
    }

    [Fact]
    public void LogoutRedirect_OnTt02_PointsAtPlatformLogout()
    {
        Assert.Equal(
            "https://platform.tt02.altinn.no/authentication/api/v1/logout",
            PlatformPortalSession.LogoutRedirect(Tt02Gateway, "https://ab.tt02.altinn.no/"));
    }

    [Fact]
    public void LogoutRedirect_OnLocalhost_ReturnsNull()
    {
        Assert.Null(PlatformPortalSession.LogoutRedirect(Tt02Gateway, "https://localhost:5173/"));
    }
}
