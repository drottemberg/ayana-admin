package club.ayana.one;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;
import java.io.File;
import java.io.IOException;
import java.util.Arrays;

/** Offer the system camera alongside the existing WebView file picker. */
final class PhotoChooserClient extends BridgeWebChromeClient {
    private final Activity activity;
    private final ActivityResultLauncher<Intent> picker;
    private ValueCallback<Uri[]> pending;
    private File photo;
    private Uri output;

    PhotoChooserClient(Bridge bridge) {
        super(bridge);
        activity = bridge.getActivity();
        picker = bridge.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            if (pending == null) return;
            if (result.getResultCode() != Activity.RESULT_OK) {
                finish(null);
            } else if (photo != null && photo.length() > 0) {
                finish(new Uri[] { output });
            } else {
                Intent data = result.getData();
                finish(data == null ? null : FileChooserParams.parseResult(result.getResultCode(), data));
            }
        });
    }

    private void finish(Uri[] result) {
        ValueCallback<Uri[]> callback = pending;
        if (photo != null && (result == null || result.length == 0 || !output.equals(result[0]))) {
            photo.delete();
        }
        pending = null;
        photo = null;
        output = null;
        callback.onReceiveValue(result);
    }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        String[] types = params.getAcceptTypes();
        if (params.getMode() != FileChooserParams.MODE_OPEN ||
            Arrays.stream(types).noneMatch(type -> "image/*".equals(type) || "image/jpeg".equals(type))) {
            return super.onShowFileChooser(view, callback, params);
        }
        if (pending != null) {
            callback.onReceiveValue(null);
            return true;
        }

        // Delegate capture to the camera app. Only the temporary file is shared.
        Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        pending = callback;
        try {
            if (camera.resolveActivity(activity.getPackageManager()) == null) {
                pending = null;
                return super.onShowFileChooser(view, callback, params);
            }
            photo = File.createTempFile("photo-", ".jpg", activity.getCacheDir());
            output = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", photo);
            camera.putExtra(MediaStore.EXTRA_OUTPUT, output);
            camera.setClipData(ClipData.newRawUri("photo", output));
            camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (params.isCaptureEnabled()) {
                picker.launch(camera);
            } else {
                Intent files = params.createIntent();
                files.putExtra(Intent.EXTRA_MIME_TYPES, types);
                Intent chooser = Intent.createChooser(files, null);
                chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camera });
                picker.launch(chooser);
            }
        } catch (IOException | RuntimeException error) {
            finish(null);
        }
        return true;
    }
}
