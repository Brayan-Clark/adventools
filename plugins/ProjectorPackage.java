package com.adventools;

import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.content.Context;
import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.ViewManager;
import java.io.IOException;
import java.net.*;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.TimeUnit;
import okhttp3.*;

public final class ProjectorPackage implements ReactPackage {
    @Override public List<NativeModule> createNativeModules(ReactApplicationContext context) {
        return Collections.singletonList(new Remote(context));
    }
    @Override public List<ViewManager> createViewManagers(ReactApplicationContext context) {
        return Collections.emptyList();
    }

    public static final class Remote extends ReactContextBaseJavaModule {
        private static final String LOCAL = "myprojector.invalid";
        private String target;
        private Network route;
        private static boolean tunnel(InetAddress ip) {
            byte[] bytes = ip.getAddress();
            return bytes.length == 4 && bytes[0] == 100 && bytes[1] >= 64;
        }
        private OkHttpClient client;

        Remote(ReactApplicationContext context) { super(context); }
        @Override public String getName() { return "ProjectorRemote"; }

        // Never share connections across different computers using the same local name.
        private synchronized OkHttpClient connect(String origin, InetAddress address) {

            OkHttpClient.Builder builder = new OkHttpClient.Builder()
                .proxy(Proxy.NO_PROXY).followRedirects(false).followSslRedirects(false)
                .retryOnConnectionFailure(false).callTimeout(6, TimeUnit.SECONDS)
                .dns(host -> {
                    if (!LOCAL.equals(host) && !address.getHostAddress().equals(host))
                        throw new UnknownHostException();
                    return Collections.singletonList(address);
                });
            // A hotspot without Internet may not be Android's default network.
            ConnectivityManager manager = (ConnectivityManager)getReactApplicationContext()
                .getSystemService(Context.CONNECTIVITY_SERVICE);
            Network selected = null;
            if (tunnel(address)) {
                Network vpn = manager.getActiveNetwork();
                NetworkCapabilities caps = vpn == null ? null : manager.getNetworkCapabilities(vpn);
                android.net.LinkProperties links = vpn == null ? null : manager.getLinkProperties(vpn);
                if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) && links != null) {
                    for (android.net.LinkAddress local : links.getLinkAddresses()) {
                        if (tunnel(local.getAddress())) selected = vpn;
                    }
                }
                if (selected == null) throw new IllegalStateException("VPN");
            } else for (Network network : manager.getAllNetworks()) {
                NetworkCapabilities caps = manager.getNetworkCapabilities(network);
                if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        && !caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                    selected = network;
                    break;
                }
            }
            if (client != null && origin.equals(target) && java.util.Objects.equals(selected, route)) return client;
            route = selected;
            if (route != null) builder.socketFactory(route.getSocketFactory());
            target = origin;
            client = builder.build();
            return client;
        }

        @ReactMethod public void request(String origin, String code, String device,
                String path, String body, Promise promise) {
            try {
                URI uri = URI.create(origin);
                String host = uri.getHost();
                if (host == null || !host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")
                        || !origin.matches("https?://[0-9.]+:11224")
                        || !device.matches("[0-9a-f]{32}") || !code.matches("[a-z0-9]{5,32}")
                        || !path.matches("/(state|sync|message|cmd/(next|prev|live|base|start|black|normal|hide|clock|white|ticker|item-[0-9]{1,5}))")
                        || body.length() > 16000) throw new IllegalArgumentException();
                InetAddress ip = InetAddress.getByName(host);
                if (!(ip instanceof Inet4Address) || (!ip.isSiteLocalAddress() && !tunnel(ip))
                        || !host.equals(ip.getHostAddress())) throw new IllegalArgumentException();
                OkHttpClient http = connect(origin, ip);
                String url = (origin.startsWith("https:") ? origin : "http://" + LOCAL + ":11224") + path;
                Request.Builder req = new Request.Builder().url(url)
                    .header("X-Projector-Code", code).header("X-Projector-Device", device);
                if (!path.equals("/state") && !path.equals("/sync"))
                    req.post(RequestBody.create(MediaType.parse("application/json"), body));
                http.newCall(req.build()).enqueue(new okhttp3.Callback() {
                    @Override public void onFailure(Call call, IOException e) {
                        synchronized (Remote.this) { if (client == http) client = null; }
                        promise.reject("WIFI", "PC inaccessible. Vérifiez le Wi-Fi et l’adresse de la régie.");
                    }
                    @Override public void onResponse(Call call, Response response) {
                        try (Response r = response) {
                            String data = r.peekBody(524289).string();
                            WritableMap result = Arguments.createMap();
                            result.putInt("status", r.code());
                            result.putString("data", data);
                            promise.resolve(result);
                        } catch (IOException e) { promise.reject("READ", "Réponse du PC interrompue."); }
                    }
                });
            } catch (Exception ex) { promise.reject("REMOTE", "Vérifiez l’adresse locale et le code de session."); }
        }
    }
}
