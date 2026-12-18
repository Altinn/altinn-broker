namespace Altinn.Broker.API.AltinnPlatformAuth;

/// <summary>
/// Sends the browser through Altinn platform Authentication so other
/// <c>*.altinn.no</c> apps see the same login. The platform only accepts an
/// https <c>goTo</c> on its own host or a subdomain, so localhost is left alone.
/// </summary>
internal static class PlatformPortalSession
{
    public const string AuthenticationPath = "/authentication/api/v1/authentication";
    public const string LogoutPath = "/authentication/api/v1/logout";

    /// <summary>
    /// Platform login URL that writes the shared session and returns to <paramref name="returnUrl"/>,
    /// or null when that address is not an https host under the platform's portal domain.
    /// </summary>
    public static string? AuthenticationRedirect(string? platformGatewayUrl, string? returnUrl)
    {
        if (!TryPortalOrigin(platformGatewayUrl, out var origin, out var portalHost)
            || !IsHttpsOnPortal(returnUrl, portalHost))
        {
            return null;
        }

        return $"{origin}{AuthenticationPath}?goTo={Uri.EscapeDataString(returnUrl!)}";
    }

    /// <summary>
    /// Platform logout URL, which clears the shared session cookie. Null unless
    /// <paramref name="returnUrl"/> is already on the portal, so local development
    /// keeps its own ID-Porten logout.
    /// </summary>
    public static string? LogoutRedirect(string? platformGatewayUrl, string? returnUrl)
    {
        if (!TryPortalOrigin(platformGatewayUrl, out var origin, out var portalHost)
            || !IsHttpsOnPortal(returnUrl, portalHost))
        {
            return null;
        }

        return $"{origin}{LogoutPath}";
    }

    private static bool TryPortalOrigin(string? platformGatewayUrl, out string origin, out string portalHost)
    {
        origin = string.Empty;
        portalHost = string.Empty;
        if (!Uri.TryCreate(platformGatewayUrl, UriKind.Absolute, out var gateway)
            || !string.Equals(gateway.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
            || !string.IsNullOrEmpty(gateway.UserInfo))
        {
            return false;
        }

        const string platformPrefix = "platform.";
        var host = gateway.Host.Trim().TrimEnd('.').ToLowerInvariant();
        if (!host.StartsWith(platformPrefix, StringComparison.Ordinal) || host.Length == platformPrefix.Length)
        {
            return false;
        }

        var parent = host[platformPrefix.Length..];
        if (parent != "altinn.no" && !parent.EndsWith(".altinn.no", StringComparison.Ordinal))
        {
            return false;
        }

        origin = gateway.GetLeftPart(UriPartial.Authority);
        portalHost = parent;
        return true;
    }

    /// <summary>
    /// Same rule as Altinn Authentication's goTo check: absolute https, no credentials,
    /// host equal to or a subdomain of the portal host.
    /// </summary>
    private static bool IsHttpsOnPortal(string? returnUrl, string portalHost)
    {
        if (!Uri.TryCreate(returnUrl, UriKind.Absolute, out var target)
            || !string.Equals(target.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
            || !string.IsNullOrEmpty(target.UserInfo))
        {
            return false;
        }

        var host = target.Host.Trim().TrimEnd('.').ToLowerInvariant();
        return host == portalHost
            || (host.Length > portalHost.Length && host.EndsWith("." + portalHost, StringComparison.Ordinal));
    }
}
