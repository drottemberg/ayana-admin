package club.ayana.one;

import android.os.Bundle;
import com.getcapacitor.plugin.WebView;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Capacitor reads this preference while creating the WebView, so clear it first.
        if (isOtaDisabled()) {
            getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, MODE_PRIVATE)
                .edit()
                .remove(WebView.CAP_SERVER_PATH)
                .remove("nextVersion")
                .remove("pastVersion")
                .commit();
        }
        super.onCreate(savedInstanceState);
        if (getBridge() != null) {
            getBridge().getWebView().setWebChromeClient(new PhotoChooserClient(getBridge()));
        }
    }

    private boolean isOtaDisabled() {
        try (InputStream stream = getAssets().open("capacitor.config.json")) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            int count;
            while ((count = stream.read(buffer)) != -1) output.write(buffer, 0, count);
            JSONObject config = new JSONObject(new String(output.toByteArray(), StandardCharsets.UTF_8));
            return "off".equals(config.getJSONObject("plugins").getJSONObject("CapacitorUpdater").optString("autoUpdate"));
        } catch (Exception error) {
            return false;
        }
    }
}
