using System.Collections.Concurrent;
using System.Security.Claims;
using System.Text.Json;

using Altinn.Broker.Common;
using Altinn.Broker.Core.Application;
using Altinn.Broker.Core.Domain;
using Altinn.Broker.Core.Domain.Enums;
using Altinn.Broker.Core.Models.Notifications;
using Altinn.Broker.Core.Models.Enums;

using Altinn.Broker.Core.Repositories;
using Altinn.Broker.Core.Services;
using Altinn.Broker.Core.Helpers;

using Microsoft.Extensions.Logging;

using OneOf;
using Altinn.Broker.Core;

namespace Altinn.Broker.Application.GetActiveFileTransferDetails;

public class GetActiveFileTransferDetailsHandler(
    IAuthorizationService authorizationService,
    IFileTransferRepository fileTransferRepository,
    IActorRepository actorRepository,
    IAltinnRegisterService altinnRegisterService,
    IFileTransferStatusRepository fileTransferStatusRepository,
    IResourceRepository resourceRepository,
    IAltinnResourceRepository altinnResourceRepository,
    IFileTransferNotificationRepository fileTransferNotificationRepository,
    IActorFileTransferStatusRepository actorFileTransferStatusRepository,
    ILogger<GetActiveFileTransferDetailsHandler> logger) : IHandler<GetActiveFileTransferDetailsRequest, GetActiveFileTransferDetailsResponse>
{
    public async Task<OneOf<GetActiveFileTransferDetailsResponse, Error>> Process(GetActiveFileTransferDetailsRequest request, ClaimsPrincipal? user, CancellationToken cancellationToken)
    {
        logger.LogInformation("Getting active file transfers details for {fileTransferId}", request.FileTransferId);
        var fileTransfer = await fileTransferRepository.GetFileTransfer(request.FileTransferId, cancellationToken);
        if (fileTransfer is null)
        {
            return Errors.FileTransferNotFound;
        }

        string? caller = request.OnBehalfOf != string.Empty ? request.OnBehalfOf : user?.GetCallerOrganizationId();
        if (caller is null)
        {
            logger.LogError("Caller not found");
            return Errors.NoAccessToResource;
        }

        if (!fileTransfer.IsSenderOrRecipient(caller))
        {
            return Errors.NoAccessToResource;
        }

        var callingActor = await actorRepository.GetActorAsync(caller.WithPrefix(), cancellationToken);
        if (callingActor is null)
        {
            return Errors.NoAccessToResource;
        }
        
       var accessToResource = await authorizationService.CheckAccessForSearch(user, fileTransfer.ResourceId, caller, cancellationToken);
        if (!accessToResource)
        {
            return Errors.NoAccessToResource;
        }

        var resource = await resourceRepository.GetResource(fileTransfer.ResourceId, cancellationToken);
        if (resource is null)
        {
            logger.LogError("Resource not found for file transfer {fileTransferId}", request.FileTransferId);
            
        }

        var resourceResponse = await altinnResourceRepository.GetResourceMetadata(fileTransfer.ResourceId, cancellationToken);
        var resourceName = resourceResponse?.Title ?? fileTransfer.ResourceId;
        var resourceServiceOwner = resourceResponse?.ServiceOwnerName;

        List<FileTransferActor> fileTransferActors = new List<FileTransferActor>()
        {
            new FileTransferActor()
            {
                Sender = fileTransfer.Sender.ActorExternalId,
                Recipients = fileTransfer.RecipientCurrentStatuses.Select(recipient => recipient.Actor.ActorExternalId).ToList()
            }
        };

        var organizationNameById = new ConcurrentDictionary<string, string?>();
        await Parallel.ForEachAsync(
            fileTransferActors.SelectMany(actor => new[] { actor.Sender }.Concat(actor.Recipients)).Distinct(),
            new ParallelOptions { MaxDegreeOfParallelism = 10, CancellationToken = cancellationToken },
            async (organizationId, ct) =>
            {
                organizationNameById[organizationId] = await altinnRegisterService.LookupOrganizationName(organizationId, ct);
            });
        
        var isSender = fileTransfer.Sender.ActorExternalId == callingActor.ActorExternalId;
        var visibleRecipientStatuses = fileTransfer.RecipientCurrentStatuses
            .Where(recipientStatus => isSender || recipientStatus.Actor.ActorExternalId == callingActor.ActorExternalId)
            .ToList();
        var notifications = fileTransfer.HasNotification
            ? await fileTransferNotificationRepository.GetNotificationsForFileTransfer(fileTransfer.FileTransferId, cancellationToken)
            : [];
        var notificationsByRecipient = GetNotificationsByRecipient(notifications, visibleRecipientStatuses.Select(recipientStatus => recipientStatus.Actor));
        var downloadsByRecipient = await GetDownloadsByRecipient(fileTransfer.FileTransferId, visibleRecipientStatuses, cancellationToken);

        var recipientDetails = fileTransferActors.SelectMany(actor => actor.Recipients).Distinct().Select(recipientId => new RecipientDetails()
        {
            Recipient = recipientId,
            RecipientName = organizationNameById.GetValueOrDefault(recipientId) ?? recipientId,
            Notification = notificationsByRecipient.GetValueOrDefault(recipientId),
            Download = downloadsByRecipient.GetValueOrDefault(recipientId),
        }).ToList();

        var fileTransferEvents = await fileTransferStatusRepository.GetFileTransferStatusHistory(request.FileTransferId, cancellationToken);
        var initializedEvent = fileTransferEvents.FirstOrDefault(fileTransferEvent => fileTransferEvent.Status == FileTransferStatus.Initialized);
        var publishedEvent = fileTransferEvents.FirstOrDefault(fileTransferEvent => fileTransferEvent.Status == FileTransferStatus.Published);
        var senderOrgNumber = fileTransfer.Sender.ActorExternalId.WithoutPrefix();

        var callerRecipientStatus = fileTransfer.RecipientCurrentStatuses
            .FirstOrDefault(recipientStatus => recipientStatus.Actor.ActorExternalId == callingActor.ActorExternalId);
        var fileTransferStatus = DetermineFileTransferStatus(fileTransfer, callerRecipientStatus);

        return new GetActiveFileTransferDetailsResponse()
        {
            FileTransferId = fileTransfer.FileTransferId,
            ResourceId = fileTransfer.ResourceId,
            ResourceName = resourceName,
            SendersFileTransferReference = fileTransfer.SendersFileTransferReference,
            FileName = fileTransfer.FileName,
            FileTransferSize = fileTransfer.FileTransferSize,
            Checksum = string.IsNullOrWhiteSpace(fileTransfer.Checksum) ? null : fileTransfer.Checksum,
            ChecksumAlgorithm = fileTransfer.ChecksumAlgorithm.ToString(),
            Created = initializedEvent?.Date,
            Published = publishedEvent?.Date,
            UseVirusScan = fileTransfer.UseVirusScan,
            Sender = senderOrgNumber,
            SenderName = organizationNameById.GetValueOrDefault(fileTransfer.Sender.ActorExternalId) ?? senderOrgNumber,
            Recipients = recipientDetails,
            PropertyList = fileTransfer.PropertyList,
            ServiceOwner = resourceServiceOwner ?? fileTransfer.ResourceId,
            ExpirationTime = fileTransfer.ExpirationTime,
            Status = fileTransferStatus,
            IsSender = isSender,
            ActorDownloadStatus = callerRecipientStatus?.Status.ToString(),
            HasNotification = fileTransfer.HasNotification,
            Notification = isSender ? GetNotificationDetails(fileTransfer, notifications) : null
        };
    }

    // The notifications are ordered when the transfer is initialized, so the orders are what is left of the
    // sender's choices: one per recipient and custom recipient, each asking for a reminder or not.
    private static NotificationDetails GetNotificationDetails(FileTransferEntity fileTransfer, List<BrokerNotificationEntity> notifications)
    {
        if (!fileTransfer.HasNotification)
        {
            return new NotificationDetails { Enabled = false, SendReminder = false, CustomRecipients = [] };
        }

        var orders = notifications
            .Where(notification => !notification.IsReminder)
            .ToList();

        return new NotificationDetails
        {
            Enabled = true,
            SendReminder = orders.Any(AsksForReminder),
            CustomRecipients = orders
                .Where(notification => notification.CustomRecipientIdentifier is not null && notification.CustomRecipientRelatedOrganization is not null)
                .Select(notification => new CustomRecipientDetails
                {
                    Identifier = notification.CustomRecipientIdentifier!,
                    RelatedOrganizationNumber = notification.CustomRecipientRelatedOrganization!.WithoutPrefix(),
                })
                .ToList(),
        };
    }

    private static bool AsksForReminder(BrokerNotificationEntity notification)
    {
        if (string.IsNullOrEmpty(notification.OrderRequest))
        {
            return false;
        }
        try
        {
            return JsonSerializer.Deserialize<NotificationOrderRequestV2>(notification.OrderRequest)?.Reminders is { Count: > 0 };
        }
        catch (JsonException)
        {
            return false;
        }
    }

    /// <summary>
    /// Each visible recipient's notification, keyed by the recipient's actor external id. The sender sees every recipient,
    /// while a recipient sees only itself.
    /// Custom recipients are counted on the recipient they are notified on behalf of, without their addresses.
    /// </summary>
    private static Dictionary<string, RecipientNotificationDetails> GetNotificationsByRecipient(
        List<BrokerNotificationEntity> notifications,
        IEnumerable<ActorEntity> visibleRecipients)
    {

        var notificationsByRecipient = new Dictionary<string, RecipientNotificationDetails>();
        foreach (var recipient in visibleRecipients)
        {
            var main = notifications.FirstOrDefault(n => n.ActorId == recipient.ActorId && !n.IsReminder);
            if (main is null)
            {
                continue;
            }
            var reminder = notifications.FirstOrDefault(n => n.ActorId == recipient.ActorId && n.IsReminder);
            var customRecipients = notifications
                .Where(n => n.ActorId is null && !n.IsReminder
                    && n.CustomRecipientRelatedOrganization?.WithoutPrefix() == recipient.ActorExternalId.WithoutPrefix())
                .ToList();

            notificationsByRecipient[recipient.ActorExternalId] = new RecipientNotificationDetails
            {
                Status = main.Status.ToString(),
                SentTime = main.NotificationSent,
                Reminder = reminder is null ? null : new NotificationReminderDetails
                {
                    Status = reminder.Status.ToString(),
                    Time = reminder.NotificationSent ?? reminder.RequestedSendTime,
                },
                CustomRecipientCount = customRecipients.Count,
                CustomRecipientsNotifiedCount = customRecipients.Count(n => n.Status == NotificationDeliveryStatus.Sent),
            };
        }
        return notificationsByRecipient;
    }

    /// <summary>
    /// Each visible recipient's download status and, once confirmed, when it confirmed, keyed by the recipient's actor
    /// external id. The confirmation time is looked up in the status history because a recipient can download again
    /// after confirming, which moves the date on its current status.
    /// </summary>
    private async Task<Dictionary<string, RecipientDownloadDetails>> GetDownloadsByRecipient(
        Guid fileTransferId,
        List<ActorFileTransferStatusEntity> visibleRecipientStatuses,
        CancellationToken cancellationToken)
    {
        var actorEvents = visibleRecipientStatuses.Any(recipientStatus => recipientStatus.Status == ActorFileTransferStatus.DownloadConfirmed)
            ? await actorFileTransferStatusRepository.GetActorEvents(fileTransferId, cancellationToken)
            : [];

        return visibleRecipientStatuses.ToDictionary(
            recipientStatus => recipientStatus.Actor.ActorExternalId,
            recipientStatus => new RecipientDownloadDetails
            {
                Status = recipientStatus.Status.ToString(),
                ConfirmedAt = actorEvents
                    .Where(actorEvent => actorEvent.Actor.ActorId == recipientStatus.Actor.ActorId && actorEvent.Status == ActorFileTransferStatus.DownloadConfirmed)
                    .Min(actorEvent => (DateTimeOffset?)actorEvent.Date),
            });
    }


    /// <summary>
    /// Derives a single frontend-facing status describing what the calling actor should see:
    /// whether the transfer has reached a terminal state (cancelled/purged/failed/all downloaded),
    /// or - while still active - whether the calling actor still needs to download it themselves,
    /// or has already downloaded and is waiting on the remaining recipients.
    /// </summary>
    private static string DetermineFileTransferStatus(FileTransferEntity fileTransfer, ActorFileTransferStatusEntity? callerRecipientStatus)
    {
        switch (fileTransfer.FileTransferStatusEntity.Status)
        {
            case FileTransferStatus.Cancelled:
                return "Cancelled";
            case FileTransferStatus.Purged:
                return "Purged";
            case FileTransferStatus.Failed:
                return "Failed";
            case FileTransferStatus.AllConfirmedDownloaded:
                return "AllDownloaded";
        }

        if (callerRecipientStatus is null)
        {
            return "AwaitingRecipients";
        }

        return callerRecipientStatus.Status == ActorFileTransferStatus.DownloadConfirmed
            ? "AwaitingOtherRecipients"
            : "AwaitingDownloadByCurrentActor";
    }

    private class FileTransferActor
    {
        public string Sender { get; set; } = string.Empty;
        public List<string> Recipients { get; set; } = new List<string>();
    }
}
