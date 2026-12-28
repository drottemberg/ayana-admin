package club.ayana.one;

import static org.junit.Assert.*;
import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.WebChromeClient.FileChooserParams;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.filters.SdkSuppress;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;

@SdkSuppress(minSdkVersion = 26)
public class PhotoChooserTest {
    @Test
    public void takePhotoFromFilePickerAndCancel() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        AtomicReference<Intent> choice = new AtomicReference<>();
        CountDownLatch canceled = new CountDownLatch(1);
        Instrumentation.ActivityMonitor monitor = new Instrumentation.ActivityMonitor() {
            @Override
            public Instrumentation.ActivityResult onStartActivity(Intent intent) {
                if (!Intent.ACTION_CHOOSER.equals(intent.getAction())) return null;
                choice.set(intent);
                return new Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null);
            }
        };
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            instrumentation.addMonitor(monitor);
            scenario.onActivity(activity -> {
                WebView web = activity.getBridge().getWebView();
                FileChooserParams params = new FileChooserParams() {
                    public String[] getAcceptTypes() { return new String[] { "image/jpeg", "image/png" }; }
                    public boolean isCaptureEnabled() { return false; }
                    public int getMode() { return MODE_OPEN; }
                    public CharSequence getTitle() { return null; }
                    public String getFilenameHint() { return null; }
                    public Intent createIntent() { return new Intent(Intent.ACTION_GET_CONTENT).setType("image/*"); }
                };
                assertTrue(web.getWebChromeClient().onShowFileChooser(web, result -> {
                    assertNull(result);
                    canceled.countDown();
                }, params));
                assertNotNull(choice.get());
                Intent camera = (Intent) choice.get().getParcelableArrayExtra(Intent.EXTRA_INITIAL_INTENTS)[0];
                assertEquals(MediaStore.ACTION_IMAGE_CAPTURE, camera.getAction());
                assertNotNull(camera.resolveActivity(activity.getPackageManager()));
                Uri output = camera.getParcelableExtra(MediaStore.EXTRA_OUTPUT);
                assertEquals(activity.getPackageName() + ".fileprovider", output.getAuthority());
                assertEquals(output, camera.getClipData().getItemAt(0).getUri());
                assertTrue((camera.getFlags() & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0);
            });
            assertTrue("Cancellation must release the file picker", canceled.await(5, TimeUnit.SECONDS));
        } finally {
            instrumentation.removeMonitor(monitor);
        }
    }
}
