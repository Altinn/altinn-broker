using System.Security.Claims;
using System.Xml;

using Altinn.Broker.Application;
using Altinn.Broker.Application.ConfirmDownload;
using Altinn.Broker.Application.PurgeFileTransfer;
using Altinn.Broker.Application.Middlewares;
using Altinn.Broker.Application.Settings;
using Altinn.Broker.Common;
using Altinn.Broker.Core;
using Altinn.Broker.Core.Application;
using Altinn.Broker.Core.Domain.Enums;
using Altinn.Broker.Core.Helpers;
using Altinn.Broker.Core.Repositories;
using Altinn.Broker.Core.Services.Enums;

using Hangfire;

using Microsoft.Extensions.Logging;

using OneOf;
using Microsoft.Extensions.Hosting;

public class ConfirmDownloadHandler(
    IFileTransferRepository fileTransferRepository,
    IFileTransferStatusRepository fileTransferStatusRepository,
    IActorFileTransferStatusRepository actorFileTransferStatusRepository,
    IResourceRepository resourceRepository,
    IAuthorizationService authorizationService,
    IBackgroundJobClient backgroundJobClient,
    EventBusMiddleware eventBus,
    ILogger<ConfirmDownloadHandler> logger) : IHandler<ConfirmDownloadRequest, Task>
{
    public async Task<OneOf<Task, Error>> Process(ConfirmDownloadRequest request, ClaimsPrincipal? user, CancellationToken cancellationToken)
    {
        logger.LogInformation("Confirming download for file transfer {fileTransferId}", request.FileTransferId);
        var fileTransfer = await fileTransferRepository.GetFileTransfer(request.FileTransferId, cancellationToken);
        if (fileTransfer is null)
        {
            return Errors.FileTransferNotFound;
        }
        string? caller;
        var isIdportenToken = await authorizationService.IsIdPortenToken(user);
        if (isIdportenToken)
        {
            if (string.IsNullOrWhiteSpace(request.OnBehalfOf))
            {
                return Errors.MissingOnBehalfOf;
            }
            var onBehalfOf = request.OnBehalfOf;
            if (!fileTransfer.IsRecipient(onBehalfOf))
            {
                return Errors.NoAccessToResource;
            }
            var hasAccess = await authorizationService.CheckIdPortenAccessAsRecipient(user, fileTransfer, onBehalfOf, cancellationToken);
            if (!hasAccess)
            {
                return Errors.NoAccessToResource;
            }
            caller = onBehalfOf.WithPrefix();
        }
        else
        {
            var hasAccess = await authorizationService.CheckAccessAsRecipient(user, fileTransfer, cancellationToken);
            if (!hasAccess)
            {
                return Errors.NoAccessToResource;
            }
            caller = user?.GetCallerOrganizationId()?.WithPrefix();
        }
        if (string.IsNullOrWhiteSpace(fileTransfer?.FileLocation))
        {
            return Errors.NoFileUploaded;
        }
        if (fileTransfer.FileTransferStatusEntity.Status != FileTransferStatus.Published)
        {
            return Errors.FileTransferNotPublished;
        }
        if (string.IsNullOrWhiteSpace(caller))
        {
            logger.LogError("Caller is not set");
            return Errors.NoAccessToResource;
        }
        if (fileTransfer.RecipientCurrentStatuses.First(recipientStatus => recipientStatus.Actor.ActorExternalId == caller).Status == ActorFileTransferStatus.DownloadConfirmed)
        {
            return Task.CompletedTask;
        }
        if (!fileTransfer.RecipientCurrentStatuses.Any(recipientStatus => recipientStatus.Actor.ActorExternalId == caller && recipientStatus.Status == ActorFileTransferStatus.DownloadStarted))
        {
            return Errors.ConfirmDownloadBeforeDownloadStarted;
        }
        bool shouldConfirmAll = fileTransfer.RecipientCurrentStatuses.Where(recipientStatus => recipientStatus.Actor.ActorExternalId != caller).All(status => status.Status >= ActorFileTransferStatus.DownloadConfirmed);
        var resource = await resourceRepository.GetResource(fileTransfer.ResourceId, cancellationToken);
        await TransactionWithRetriesPolicy.Execute(async (cancellationToken) =>
        {
            backgroundJobClient.Enqueue(() => eventBus.Publish(AltinnEventType.DownloadConfirmed, fileTransfer.ResourceId, fileTransfer.FileTransferId.ToString(), caller, Guid.NewGuid(), AltinnEventSubjectRole.Recipient));
            backgroundJobClient.Enqueue(() => eventBus.Publish(AltinnEventType.DownloadConfirmed, fileTransfer.ResourceId, fileTransfer.FileTransferId.ToString(), fileTransfer.Sender.ActorExternalId, Guid.NewGuid(), AltinnEventSubjectRole.Sender));
            var vendor = user?.GetCallerVendorId()?.WithPrefix();
            await actorFileTransferStatusRepository.InsertActorFileTransferStatus(request.FileTransferId, ActorFileTransferStatus.DownloadConfirmed, caller, vendor, cancellationToken);
            if (shouldConfirmAll)
            {
                backgroundJobClient.Enqueue(() => eventBus.Publish(AltinnEventType.AllConfirmedDownloaded, fileTransfer.ResourceId, fileTransfer.FileTransferId.ToString(), fileTransfer.Sender.ActorExternalId, Guid.NewGuid(), AltinnEventSubjectRole.Sender));
                await fileTransferStatusRepository.InsertFileTransferStatus(request.FileTransferId, FileTransferStatus.AllConfirmedDownloaded, detailedFileTransferStatus: null, cancellationToken: cancellationToken);
                if (resource!.PurgeFileTransferAfterAllRecipientsConfirmed)
                {
                    var gracePeriod = resource.PurgeFileTransferGracePeriod ?? XmlConvert.ToTimeSpan(ApplicationConstants.DefaultGracePeriod);
                    backgroundJobClient.Schedule<PurgeFileTransferHandler>((expireFileTransferHandler) => expireFileTransferHandler.Process(new PurgeFileTransferRequest
                    {
                        FileTransferId = request.FileTransferId,
                        PurgeTrigger = PurgeTrigger.AllConfirmedDownloaded
                    }, null, cancellationToken), DateTime.UtcNow.Add(gracePeriod));
                }
            }
            return Task.CompletedTask;
        }, logger, cancellationToken);
        return Task.CompletedTask;
    }
}
