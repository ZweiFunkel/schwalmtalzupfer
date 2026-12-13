package de.schwalmtalzupfer.search;

import de.schwalmtalzupfer.config.SiteSettingsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

@Service
@RequiredArgsConstructor
public class StorageSearchService {
    private final S3Client s3;
    private final SiteSettingsRepository settings;
    @Value("${app.r2.bucket}") private String bucket;
    private static final long FRESH_MS = 120_000;
    private final Map<String, Snapshot> cache = new java.util.concurrent.ConcurrentHashMap<>();
    private final Set<String> refreshing = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private record Snapshot(long expires, List<String> keys) {}
    public record Documents(List<SearchController.Result> results, List<String> unavailable) {}
    private String setting(String key) {
        return settings.findBySettingKey(key).map(s -> Objects.toString(s.getSettingValue(), "").strip()).orElse("");
    }
    private static String prefix(String value) { return value.isEmpty() || value.endsWith("/") ? value : value + "/"; }
    /**
     * Auflistung aus dem Cache. Ist sie veraltet, wird sofort der alte Stand geliefert und im Hintergrund
     * neu geladen - so wartet die Suche nur beim allerersten Mal auf R2 (Auflisten kann Sekunden dauern).
     */
    private final Map<String, java.time.Instant> modified = new java.util.concurrent.ConcurrentHashMap<>();
    private List<String> keys(String root) {
        Snapshot hit = cache.get(root);
        if (hit == null) return load(root);
        if (hit.expires <= System.currentTimeMillis() && refreshing.add(root)) {
            Thread.ofVirtual().start(() -> {
                try { load(root); } catch (RuntimeException ignored) { /* alter Stand bleibt */ }
                finally { refreshing.remove(root); }
            });
        }
        return hit.keys;
    }
    private List<String> load(String root) {
        var objects = s3.listObjectsV2Paginator(ListObjectsV2Request.builder().bucket(bucket).prefix(root)
            .overrideConfiguration(c -> c.apiCallTimeout(Duration.ofSeconds(15)).apiCallAttemptTimeout(Duration.ofSeconds(8))).build())
            .contents().stream().filter(o -> !o.key().endsWith("/") && !o.key().startsWith("_versions/")).toList();
        objects.forEach(o -> { if (o.lastModified() != null) modified.put(o.key(), o.lastModified()); });
        List<String> result = objects.stream().map(o -> o.key()).toList();
        cache.put(root, new Snapshot(System.currentTimeMillis() + FRESH_MS, result));
        return result;
    }
    /** Neue Bilder-Ordner einer Galerie an einem Tag (Datum = aeltestes Bild im Ordner). */
    public record NeueBilder(String route, java.time.Instant seit, List<String> ordner, String href) {}

    public List<NeueBilder> neueBilder() {
        String internalRoot = prefix(setting("galerie_intern_prefix"));
        List<NeueBilder> result = new ArrayList<>(neueBilder("galerie/", "galerie", internalRoot));
        if (!internalRoot.isBlank()) result.addAll(neueBilder(internalRoot, "galerie-intern", ""));
        return result;
    }

    private List<NeueBilder> neueBilder(String root, String route, String excludedRoot) {
        try {
            Map<String, java.time.Instant> folders = new TreeMap<>();
            for (String key : keys(root)) {
                if (!excludedRoot.isBlank() && key.startsWith(excludedRoot)) continue;
                if (!key.toLowerCase(Locale.ROOT).matches(".*\\.(jpg|jpeg|png|webp|gif)$")) continue;
                String relative = key.substring(root.length());
                java.time.Instant date = modified.get(key);
                if (!relative.contains("/") || date == null) continue;
                folders.merge(relative.substring(0, relative.lastIndexOf('/')), date, (a, b) -> a.isBefore(b) ? a : b);
            }
            Map<java.time.LocalDate, List<Map.Entry<String, java.time.Instant>>> days = new TreeMap<>();
            folders.entrySet().forEach(f -> days.computeIfAbsent(f.getValue().atZone(java.time.ZoneId.of("Europe/Berlin")).toLocalDate(),
                    d -> new ArrayList<>()).add(f));
            return days.values().stream().map(list -> new NeueBilder(route, list.get(0).getValue(),
                    list.stream().map(f -> f.getKey().replace("/", " / ")).toList(),
                    "/" + path(list.size() == 1 ? route + "/" + list.get(0).getKey() + "/" : route))).toList();
        } catch (RuntimeException exception) { return List.of(); }
    }
    /** Cache beim Start vorwaermen, damit schon die erste Suche schnell ist. */
    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    public void warmUp() {
        Thread.ofVirtual().start(() -> {
            try { documents(true, true); } catch (RuntimeException ignored) { }
        });
    }
    private static String path(String value) {
        return Arrays.stream(value.split("/")).map(s -> URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20")).reduce((a,b) -> a + "/" + b).orElse("");
    }
    public Documents documents(boolean signedIn, boolean notesAccess) {
        List<SearchController.Result> result = new ArrayList<>();
        List<String> unavailable = new ArrayList<>();
        String internalRoot = prefix(setting("galerie_intern_prefix"));
        gallery(result, unavailable, "galerie/", "galerie/", internalRoot, "Galerie");
        if (signedIn && !internalRoot.isBlank()) gallery(result, unavailable, internalRoot, "galerie-intern/", "", "Interne Galerie");
        if (notesAccess) {
            try {
                for (String key : keys(prefix(setting("noten_prefix")))) {
                    String name = key.substring(key.lastIndexOf('/') + 1);
                    result.add(new SearchController.Result(name, key.replace('/', ' '), "/api/noten/preview?key=" + URLEncoder.encode(key, StandardCharsets.UTF_8), "Noten"));
                }
            } catch (RuntimeException exception) { unavailable.add("Noten"); }
        }
        return new Documents(result, unavailable);
    }
    private void gallery(List<SearchController.Result> result, List<String> unavailable, String root, String route, String excludedRoot, String kind) {
        try {
            Set<String> folders = new LinkedHashSet<>();
            for (String key : keys(root)) {
                if (!excludedRoot.isBlank() && key.startsWith(excludedRoot)) continue;
                if (!key.toLowerCase(Locale.ROOT).matches(".*\\.(jpg|jpeg|png|webp|gif)$")) continue;
                String relative = key.substring(root.length());
                String parent = relative.contains("/") ? relative.substring(0, relative.lastIndexOf('/') + 1) : "";
                folders.add(parent);
                result.add(new SearchController.Result(relative.substring(relative.lastIndexOf('/') + 1), relative.replace('/', ' '), "/" + path(route + parent), kind));
            }
            for (String folder : folders) if (!folder.isEmpty()) result.add(new SearchController.Result(folder.replace('/', ' ').strip(), "", "/" + path(route + folder), kind));
        } catch (RuntimeException exception) { unavailable.add(kind); }
    }
}
