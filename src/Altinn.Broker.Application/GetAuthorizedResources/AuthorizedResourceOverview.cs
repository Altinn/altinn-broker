namespace Altinn.Broker.Application.GetAuthorizedResources;

public class AuthorizedResourceOverview
{
    public required string ResourceId { get; set; }
    public string? Name { get; set; }
    public string? ServiceOwnerName { get; set; }
    public bool CanSend { get; set; }
    public bool CanReceive { get; set; }
    public bool CanPublish { get; set; }
    /// <summary>Whether the requested party is an organization in the Altinn service-owner catalog.</summary>
    public bool IsServiceOwner { get; set; }
    /// <summary>Whether the requested party owns this broker resource.</summary>
    public bool IsOwned { get; set; }
    /// <summary>The user has publish on digdir-broker-administrasjon for the requested party.</summary>
    public bool HasConfigureAccess { get; set; }
    /// <summary>
    /// False when the requested party has no one to address on the resource: it has no access list,
    /// and no required party other than the party itself. True does not promise recipients.
    /// </summary>
    public bool CanHaveRecipients { get; set; }
}
