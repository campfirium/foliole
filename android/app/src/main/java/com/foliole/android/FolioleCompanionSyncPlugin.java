package com.foliole.android;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "FolioleCompanionSync")
public class FolioleCompanionSyncPlugin extends Plugin {
    private FolioleCompanionNsdDiscoverySession discoverySession;
    private final ExecutorService fileExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService displayExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService signingExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService framedSendExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService attachmentReceiveExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService syncFileExecutor = Executors.newSingleThreadExecutor();
    final FolioleCompanionFramedSyncPayloadBudgetActions payloadBudget = new FolioleCompanionFramedSyncPayloadBudgetActions();
    private volatile boolean lifecycleActive = true;
    private final FolioleCompanionSyncGroupProvider.Startup providerStartup =
        new FolioleCompanionSyncGroupProvider.Startup(this);

    @PluginMethod public void postRequestSyncHttp(PluginCall call) {
        FolioleCompanionRequestSyncHttp.post(getContext(), call,
            call.getObject("attachment_receive") == null ? framedSendExecutor : attachmentReceiveExecutor);
    }

    @PluginMethod public void cancelRequestSyncHttp(PluginCall call) {
        try { FolioleCompanionRequestSyncHttp.cancel(call); }
        catch (Exception error) { call.reject(error.getMessage(), error); }
    }

    @PluginMethod public void accessFramedSyncFile(PluginCall call) {
        FolioleCompanionSyncAsync.run(syncFileExecutor, call, "Failed to access Sync file.", () ->
            FolioleCompanionFramedSyncFileActions.access(getContext(), call));
    }

    @Override public void load() {
        super.load();
        try {
            FolioleCompanionSyncGroupDataBridge.install(getContext(), this, this::dispatchDataRequest);
            payloadBudget.attach(getBridge());
            FolioleCompanionSyncBackgroundActions.listen(this::notifyListeners);
        } catch (Exception error) {
            android.util.Log.w("FolioleSyncDiscovery", "Monitor unavailable", error);
        }
    }

    @PluginMethod public void maintainAttachmentFiles(PluginCall call) {
        fileExecutor.execute(() -> {
            try { call.resolve(FolioleAttachmentMaintenanceFiles.execute(getContext(), call)); }
            catch (Exception error) {
                call.reject(FolioleCompanionPluginErrors.withCause("Attachment maintenance failed", error), error);
            }
        });
    }

    @PluginMethod public void requestWebDavRelay(PluginCall call) {
        FolioleCompanionWebDavHttp.start(getContext(), call, framedSendExecutor);
    }

    @PluginMethod public void prepareWebDavCredentialDelivery(PluginCall call) {
        FolioleCompanionSyncAsync.run(signingExecutor, call, "WebDAV credential setup failed.",
            () -> FolioleWebDavCredentialDelivery.prepare(getContext(), call));
    }

    @PluginMethod public void confirmWebDavCredentialDelivery(PluginCall call) {
        FolioleCompanionSyncAsync.run(signingExecutor, call, "WebDAV credential confirmation failed.",
            () -> FolioleWebDavCredentialDelivery.confirm(call));
    }

    @PluginMethod public void installWebDavCredentialDelivery(PluginCall call) {
        FolioleCompanionSyncAsync.run(signingExecutor, call, "WebDAV credential installation failed.",
            () -> FolioleWebDavCredentialDelivery.install(getContext(), call));
    }

    @PluginMethod public void cancelWebDavRelay(PluginCall call) {
        FolioleCompanionWebDavHttp.cancel(call);
    }

    @PluginMethod public void desktopHttpRequest(PluginCall call) {
        FolioleCompanionNetworkPluginActions.desktopHttpRequest(getContext(), call);
    }

    @PluginMethod public void beginSyncRun(PluginCall call) {
        try { call.resolve(FolioleCompanionSyncTrigger.begin(call)); }
        catch (Exception error) { call.reject("Sync command is unavailable.", error); }
    }

    @PluginMethod public void loadDiscoveryCandidates(PluginCall call) {
        try {
            FolioleCompanionNetworkPluginActions.loadDiscoveryCandidates(getContext(), call);
        } catch (Exception error) {
            call.reject(FolioleCompanionPluginErrors.withCause("Failed to load Sync Group candidates.", error), error);
        }
    }

    @PluginMethod public void loadSyncGroupDeviceIdentity(PluginCall call) {
        try {
            call.resolve(FolioleCompanionSyncDeviceIdentity.load(
                getContext(), call.getString("database_path", "")));
        } catch (Exception error) {
            call.reject("Failed to load Device identity.", error);
        }
    }

    @PluginMethod public void startDiscoverySession(PluginCall call) {
        try {
            if (discoverySession == null) discoverySession = new FolioleCompanionNsdDiscoverySession(
                getContext(), event -> getActivity().runOnUiThread(() -> notifyListeners("syncGroupDiscoveryChanged", event)));
            call.resolve(discoverySession.start());
        } catch (Exception error) { call.reject("Sync Group discovery is unavailable.", error); }
    }

    @PluginMethod public void stopDiscoverySession(PluginCall call) {
        call.resolve(discoverySession == null ? new JSObject() : discoverySession.stop());
    }

    @PluginMethod public void startSyncGroupProvider(PluginCall call) {
        async(call, "Failed to start Sync Group provider.", providerStartup.begin(
            getContext(), getActivity(), call.getData(), payloadBudget.configuredOwner(), this::dispatchProviderState,
            this::isParticipating));
    }

    @PluginMethod public void stopSyncGroupProvider(PluginCall call) {
        providerStartup.cancel();
        async(call, "Failed to stop Sync Group provider.", () -> {
            JSObject result = FolioleCompanionSyncGroupProvider.stop(this);
            return withParticipation(result);
        });
    }

    @PluginMethod public void loadSyncGroupProviderState(PluginCall call) {
        try { call.resolve(withParticipation(FolioleCompanionSyncGroupProvider.state())); }
        catch (Exception error) { call.reject("Failed to load Sync participation state.", error); }
    }

    @PluginMethod public void loadSyncParticipationState(PluginCall call) {
        try { call.resolve(FolioleCompanionSyncParticipationStore.state(getContext(), lifecycleActive)); }
        catch (Exception error) { call.reject("Failed to load Sync participation state.", error); }
    }

    @PluginMethod public void setSyncEnabled(PluginCall call) {
        setParticipation(call, "syncEnabled");
    }

    @PluginMethod public void setSyncPaused(PluginCall call) {
        setParticipation(call, "syncPaused");
    }

    @PluginMethod public void beginSyncBackgroundWork(PluginCall call) {
        FolioleCompanionSyncBackgroundActions.begin(getContext(), call);
    }

    @PluginMethod public void updateSyncBackgroundWork(PluginCall call) {
        FolioleCompanionSyncBackgroundActions.update(getContext(), call);
    }

    @PluginMethod public void endSyncBackgroundWork(PluginCall call) {
        FolioleCompanionSyncBackgroundActions.end(call);
    }

    @PluginMethod public void setSyncScreenAwake(PluginCall call) {
        FolioleCompanionSyncScreenAwake.hold(getActivity(), Boolean.TRUE.equals(call.getBoolean("active")));
        call.resolve();
    }

    @PluginMethod public void acceptSyncGroupJoinRequest(PluginCall call) {
        async(call, "Failed to accept Device.", () ->
            withParticipation(FolioleCompanionSyncGroupProvider.accept(getContext(), call)));
    }

    @PluginMethod public void rejectSyncGroupJoinRequest(PluginCall call) {
        async(call, "Failed to reject Device.", () ->
            withParticipation(FolioleCompanionSyncGroupProvider.reject(getContext(), call)));
    }

    @PluginMethod public void resolveSyncGroupDataRequest(PluginCall call) {
        try {
            FolioleCompanionSyncGroupDataBridge.current().resolve(call.getData());
            call.resolve();
        } catch (Exception error) {
            call.reject(FolioleCompanionPluginErrors.withCause("Failed to resolve Sync Group data request.", error), error);
        }
    }

    @PluginMethod public void configureFramedSyncPayloadBudget(PluginCall call) {
        payloadBudget.configureAsync(call);
    }

    @PluginMethod public void closeFramedSyncPayloadBudget(PluginCall call) {
        payloadBudget.closeAsync(call);
    }

    @PluginMethod public void validateFramedSyncPayloadLoan(PluginCall call) {
        payloadBudget.validateNow(call);
    }

    @PluginMethod public void releaseFramedSyncPayloadLoan(PluginCall call) {
        payloadBudget.releaseNow(call);
    }

    @PluginMethod public void signCompanionSyncRequest(PluginCall call) {
        // Credential reads may wait for a database writer that is awaiting fileExecutor.
        FolioleCompanionSyncAsync.run(signingExecutor, call, "Failed to sign Sync Group request.", () ->
            FolioleCompanionSyncGroupSigning.sign(getContext(), call));
    }

    @PluginMethod public void readRemoteImageResponse(PluginCall call) {
        async(call, "Failed to read image response.", () -> FolioleRemoteImageFiles.read(call));
    }

    @PluginMethod public void readRemoteWebPage(PluginCall call) {
        async(call, "Failed to read page.", () -> FolioleRemoteImageFiles.readPage(call));
    }

    @PluginMethod public void downloadRemoteFile(PluginCall call) {
        async(call, "Failed to download file.", () -> FolioleRemoteImageFiles.download(getContext(), call));
    }

    @PluginMethod public void removeDownloadedFile(PluginCall call) {
        async(call, "Failed to remove file.", () -> FolioleRemoteImageFiles.removeDownload(getContext(), call));
    }

    @PluginMethod public void readDownloadedFile(PluginCall call) {
        async(call, "Failed to read file.", () -> FolioleRemoteImageFiles.readDownload(getContext(), call));
    }

    @PluginMethod public void writeImageAttachment(PluginCall call) {
        async(call, "Failed to store image.", () -> FolioleRemoteImageFiles.write(getContext(), call));
    }

    @PluginMethod public void resolveAttachmentResource(PluginCall call) {
        if (BuildConfig.DEBUG) android.util.Log.d("FolioleImage", "resolveAttachmentResource");
        // Display must not queue behind maintenance or image writes; any trash restore still takes withRemoval.
        FolioleCompanionSyncAsync.run(displayExecutor, call, "Failed to resolve companion attachment resource.", () ->
            FolioleCompanionResourcePluginActions.resolveAttachmentResource(getContext(), call));
    }

    private void async(PluginCall call, String message, FolioleCompanionSyncAsync.Work work) {
        FolioleCompanionSyncAsync.run(fileExecutor, call, message, work);
    }

    private void dispatchDataRequest(JSObject event) throws Exception {
        FolioleCompanionSyncPluginEvents.dataRequest(getContext(), getActivity(), event, this::notifyListeners);
    }

    private void dispatchProviderState() {
        FolioleCompanionSyncPluginEvents.providerState(getContext(), getActivity(), lifecycleActive, this::notifyListeners);
    }

    private void setParticipation(PluginCall call, String name) {
        if (("syncEnabled".equals(name) && Boolean.FALSE.equals(call.getBoolean("sync_enabled")))
            || ("syncPaused".equals(name) && Boolean.TRUE.equals(call.getBoolean("sync_paused")))) {
            providerStartup.cancel();
        }
        async(call, "Failed to update Sync participation.", () -> {
            FolioleCompanionSyncParticipationActions.set(getContext(), call, name, lifecycleActive);
            FolioleCompanionSyncGroupProvider.reconcile(this, getActivity(), isParticipating());
            return FolioleCompanionSyncParticipationStore.state(getContext(), lifecycleActive);
        });
    }

    private boolean isParticipating() throws Exception {
        return FolioleCompanionSyncParticipationStore.isParticipating(getContext(), lifecycleActive);
    }

    private JSObject withParticipation(JSObject result) throws Exception {
        return FolioleCompanionSyncPluginEvents.withParticipation(getContext(), lifecycleActive, result);
    }

    @Override protected void handleOnDestroy() {
        lifecycleActive = false;
        providerStartup.cancel();
        payloadBudget.destroy();
        fileExecutor.execute(() -> {
            FolioleCompanionSyncGroupProvider.pause(this);
            FolioleCompanionSyncGroupDataBridge.uninstall(this);
        });
        super.handleOnDestroy();
        fileExecutor.shutdown();
        displayExecutor.shutdown();
        signingExecutor.shutdown();
        framedSendExecutor.shutdown();
        attachmentReceiveExecutor.shutdown();
        syncFileExecutor.shutdown();
    }

    @Override protected void handleOnPause() {
        lifecycleActive = false;
        providerStartup.suspend();
        fileExecutor.execute(() -> FolioleCompanionSyncGroupProvider.pause(this));
        super.handleOnPause();
    }

    @Override protected void handleOnResume() {
        super.handleOnResume();
        lifecycleActive = true;
        var retry = providerStartup.resume(getContext(), getActivity(), payloadBudget.configuredOwner(),
            this::dispatchProviderState, this::isParticipating);
        fileExecutor.execute(() -> {
            try {
                if (retry != null) retry.run();
                FolioleCompanionSyncGroupProvider.reconcile(this, getActivity(), isParticipating());
            }
            catch (Exception error) { android.util.Log.w("FolioleSyncProvider", "Resume failed", error); }
        });
    }

}
