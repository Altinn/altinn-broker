namespace Altinn.Broker.API.Authentication;

/// <summary>
/// Decides whether <c>/authentication/me</c> may treat the browser as signed in.
/// The shared Altinn runtime cookie is a platform JWT. Download only accepts an
/// end user when the Broker session also carries the ID-Porten identity, so a
/// platform session by itself must send the SPA through Broker login.
/// </summary>
internal static class BrokerSessionProbe
{
    public static bool HasCurrentBrokerSession(bool brokerCookieAuthenticated, string? brokerUserId, string? platformUserId)
    {
        if (!brokerCookieAuthenticated)
        {
            return false;
        }

        // No shared session to compare with, or one of the tokens has no user id.
        if (string.IsNullOrEmpty(brokerUserId) || string.IsNullOrEmpty(platformUserId))
        {
            return true;
        }

        return string.Equals(brokerUserId, platformUserId, StringComparison.Ordinal);
    }
}
