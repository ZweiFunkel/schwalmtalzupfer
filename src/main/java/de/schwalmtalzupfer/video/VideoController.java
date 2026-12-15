package de.schwalmtalzupfer.video;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/intern/videos")
@RequiredArgsConstructor
public class VideoController {

    private final VideoRepository videoRepository;

    @Value("${youtube.api.key:}")
    private String youtubeApiKey;

    // Cache: playlistId → (timestamp, items); kurz, damit Aenderungen auf YouTube bald sichtbar sind
    private final ConcurrentHashMap<String, Object[]> playlistCache = new ConcurrentHashMap<>();
    private static final long CACHE_TTL_MS = 5 * 60 * 1000L;

    /** Alle Videos abrufen - für alle angemeldeten Nutzer */
    @GetMapping
    @PreAuthorize("hasAnyRole('GUEST', 'MEMBER', 'BOARD', 'ADMIN')")
    public List<Video> getAll(Authentication auth) {
        boolean privileged = isPrivileged(auth);
        List<Video> out = new ArrayList<>();
        for (Video v : videoRepository.findAllByOrderByPositionAscTitleAsc()) {
            boolean released = isReleased(v);
            if (privileged || released) {
                v.setReleased(released);
                out.add(v);
            } else {
                // Teaser: nur Einordnung, Titel und Termin - nie YouTube-ID oder Titelbild
                out.add(Video.builder().id(v.getId()).category(v.getCategory()).year(v.getYear()).day(v.getDay())
                        .subcategory(v.getSubcategory()).tags(v.getTags()).type(v.getType()).title(v.getTitle())
                        .position(v.getPosition()).releaseAt(v.getReleaseAt()).youtubeId("").released(false).build());
            }
        }
        return out;
    }

    /** Freigegeben = Link hinterlegt und Freigabezeitpunkt (Berlin) erreicht oder nicht gesetzt. */
    public static boolean isReleased(Video v) {
        if (v.getYoutubeId() == null || v.getYoutubeId().isBlank()) return false;
        return v.getReleaseAt() == null
                || !v.getReleaseAt().isAfter(java.time.LocalDateTime.now(java.time.ZoneId.of("Europe/Berlin")));
    }

    private static boolean isPrivileged(Authentication auth) {
        return auth != null && auth.isAuthenticated() && auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_BOARD") || a.getAuthority().equals("ROLE_ADMIN"));
    }

    private final java.util.Set<String> playlistRefreshing = java.util.concurrent.ConcurrentHashMap.newKeySet();

    /**
     * Fuer die Suche: liefert sofort den Cache (auch veraltet) und laedt fehlende/abgelaufene Playlists im
     * Hintergrund nach, damit eine Suche nie auf YouTube warten muss.
     */
    @SuppressWarnings("unchecked")
    public List<PlaylistItem> cachedPlaylistItems(String playlistId) {
        Object[] cached = playlistCache.get(playlistId);
        boolean stale = cached == null || Instant.now().toEpochMilli() - (long) cached[0] >= CACHE_TTL_MS;
        if (stale && playlistRefreshing.add(playlistId)) {
            Thread.ofVirtual().start(() -> {
                try { getPlaylistItems(playlistId); } catch (RuntimeException ignored) { }
                finally { playlistRefreshing.remove(playlistId); }
            });
        }
        return cached == null ? List.of() : (List<PlaylistItem>) cached[1];
    }

    /** Playlist-Inhalte nur fuer freigegebene (bzw. als Vorstand fuer alle) Eintraege - sonst gaebe es einen Umweg am Teaser vorbei. */
    @GetMapping("/playlist/{playlistId}")
    @PreAuthorize("hasAnyRole('GUEST', 'MEMBER', 'BOARD', 'ADMIN')")
    public ResponseEntity<List<PlaylistItem>> playlist(@PathVariable String playlistId, Authentication auth) {
        List<Video> owners = videoRepository.findAllByYoutubeId(playlistId);
        boolean allowed = !owners.isEmpty() && (isPrivileged(auth) || owners.stream().anyMatch(VideoController::isReleased));
        if (!allowed) return ResponseEntity.notFound().build();
        return getPlaylistItems(playlistId);
    }

    /** Playlist-Videos von YouTube abrufen (mit 5 Minuten Cache) */
    public ResponseEntity<List<PlaylistItem>> getPlaylistItems(String playlistId) {
        // Cache prüfen
        Object[] cached = playlistCache.get(playlistId);
        if (cached != null) {
            long cachedAt = (long) cached[0];
            if (Instant.now().toEpochMilli() - cachedAt < CACHE_TTL_MS) {
                @SuppressWarnings("unchecked")
                List<PlaylistItem> cachedItems = (List<PlaylistItem>) cached[1];
                System.out.println("Cache hit for playlist: " + playlistId + " (" + cachedItems.size() + " items)");
                return ResponseEntity.ok(cachedItems);
            }
        }

        System.out.println("=== Playlist Request (cache miss) ===");
        System.out.println("Playlist ID: " + playlistId);
        System.out.println("API Key length: " + (youtubeApiKey == null ? "null" : youtubeApiKey.length()));

        if (youtubeApiKey == null || youtubeApiKey.isEmpty()) {
            System.out.println("API Key is null or empty - returning empty list");
            return ResponseEntity.ok(new ArrayList<>());
        }

        try {
            var requestFactory = new org.springframework.http.client.SimpleClientHttpRequestFactory();
            requestFactory.setConnectTimeout(3000);
            requestFactory.setReadTimeout(5000);
            RestTemplate restTemplate = new RestTemplate(requestFactory);
            String url = String.format(
                "https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=%s&key=%s",
                playlistId, youtubeApiKey
            );


            @SuppressWarnings("unchecked")
            Map<String, Object> response = restTemplate.getForObject(url, Map.class);


            List<PlaylistItem> items = new ArrayList<>();

            while (response != null && response.containsKey("items")) {
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> itemsList = (List<Map<String, Object>>) response.get("items");
                for (Map<String, Object> item : itemsList) {
                    try {
                        @SuppressWarnings("unchecked")
                        Map<String, Object> snippet = (Map<String, Object>) item.get("snippet");
                        if (snippet == null) continue;
                        @SuppressWarnings("unchecked")
                        Map<String, Object> resourceId = (Map<String, Object>) snippet.get("resourceId");
                        if (resourceId == null) continue;
                        String videoId = (String) resourceId.get("videoId");
                        if (videoId == null || videoId.isBlank()) continue;

                        // Skip deleted/private videos ("Deleted video" / "Private video")
                        String title = (String) snippet.get("title");
                        if (title == null || title.equals("Deleted video") || title.equals("Private video")) continue;

                        @SuppressWarnings("unchecked")
                        Map<String, Object> thumbnails = (Map<String, Object>) snippet.get("thumbnails");
                        String thumbUrl = null;
                        if (thumbnails != null) {
                            for (String size : new String[]{"medium", "default", "high", "standard", "maxres"}) {
                                @SuppressWarnings("unchecked")
                                Map<String, Object> t = (Map<String, Object>) thumbnails.get(size);
                                if (t != null && t.get("url") != null) {
                                    thumbUrl = (String) t.get("url");
                                    break;
                                }
                            }
                        }
                        // Fallback: YouTube thumbnail URL by video ID
                        if (thumbUrl == null) {
                            thumbUrl = "https://img.youtube.com/vi/" + videoId + "/mqdefault.jpg";
                        }

                        PlaylistItem playlistItem = new PlaylistItem();
                        playlistItem.setVideoId(videoId);
                        playlistItem.setTitle(title);
                        playlistItem.setThumbnail(thumbUrl);
                        items.add(playlistItem);
                    } catch (Exception itemEx) {
                        System.err.println("Skipping playlist item due to error: " + itemEx.getMessage());
                    }
                }
                String nextPage = (String) response.get("nextPageToken");
                if (nextPage == null || nextPage.isBlank()) break;
                response = restTemplate.getForObject(url + "&pageToken=" + java.net.URLEncoder.encode(nextPage, java.nio.charset.StandardCharsets.UTF_8), Map.class);
            }

            System.out.println("Returning " + items.size() + " items");
            // Ergebnis cachen (auch leere Liste, um wiederholte API-Calls bei privaten Playlists zu vermeiden)
            playlistCache.put(playlistId, new Object[]{Instant.now().toEpochMilli(), items});
            return ResponseEntity.ok(items);
        } catch (Exception e) {
            System.err.println("ERROR fetching playlist: " + e.getMessage());
            e.printStackTrace();
            // YouTube nicht erreichbar: lieber den alten Stand als eine leere Liste
            @SuppressWarnings("unchecked")
            List<PlaylistItem> stale = cached != null ? (List<PlaylistItem>) cached[1] : new ArrayList<>();
            return ResponseEntity.ok(stale);
        }
    }

    /** Leeres Titelbild -> null; bei Einzelvideos das YouTube-Standardbild eintragen. */
    static void fillThumbnail(Video v) {
        String t = v.getThumbnailUrl();
        if (t != null && t.isBlank()) t = null;
        if (t == null && "VIDEO".equals(v.getType()) && v.getYoutubeId() != null && !v.getYoutubeId().isBlank()) {
            t = "https://img.youtube.com/vi/" + v.getYoutubeId() + "/hqdefault.jpg";
        }
        v.setThumbnailUrl(t);
    }

    private static final String YT_BILD = "https://img.youtube.com/vi/";

    /** Playlisten haben kein festes YouTube-Bild: dafuer das erste Video der Liste nehmen. */
    void fillPlaylistThumbnail(Video v) {
        if (v.getThumbnailUrl() != null || !"PLAYLIST".equals(v.getType())
                || v.getYoutubeId() == null || v.getYoutubeId().isBlank()) return;
        List<PlaylistItem> items = getPlaylistItems(v.getYoutubeId()).getBody();
        if (items != null && !items.isEmpty()) v.setThumbnailUrl(YT_BILD + items.get(0).getVideoId() + "/hqdefault.jpg");
    }

    /** Fehlende Vorschaubilder nachholen (Link spaeter ergaenzt, Playlist anfangs leer, YouTube nicht erreichbar). */
    @Scheduled(initialDelay = 60_000, fixedDelay = 10 * 60_000)
    public void fehlendeVorschaubilder() {
        for (Video v : videoRepository.findAllByOrderByPositionAscTitleAsc()) {
            if (v.getThumbnailUrl() != null && !v.getThumbnailUrl().isBlank()) continue;
            fillThumbnail(v);
            fillPlaylistThumbnail(v);
            if (v.getThumbnailUrl() != null) videoRepository.save(v);
        }
    }

    /** Neues Video anlegen - nur Vorstand/Admin */
    @PostMapping
    @PreAuthorize("hasAnyRole('BOARD', 'ADMIN')")
    public ResponseEntity<Video> create(@RequestBody Video video) {
        video.setId(null);
        org.slf4j.LoggerFactory.getLogger(VideoController.class).info("Video create: title={} releaseAt={}", video.getTitle(), video.getReleaseAt());
        video.setYoutubeId(video.getYoutubeId() == null ? null : video.getYoutubeId().trim());
        fillThumbnail(video);
        fillPlaylistThumbnail(video);
        return ResponseEntity.ok(videoRepository.save(video));
    }

    /** Video aktualisieren - nur Vorstand/Admin */
    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('BOARD', 'ADMIN')")
    public ResponseEntity<Video> update(@PathVariable UUID id, @RequestBody Video video) {
        Video alt = videoRepository.findById(id).orElse(null);
        if (alt == null) return ResponseEntity.notFound().build();
        video.setId(id);
        org.slf4j.LoggerFactory.getLogger(VideoController.class).info("Video update: title={} releaseAt={}", video.getTitle(), video.getReleaseAt());
        video.setYoutubeId(video.getYoutubeId() == null ? null : video.getYoutubeId().trim());
        // Anderer Link: ein automatisch gezogenes Bild passt nicht mehr
        if (!Objects.equals(alt.getYoutubeId(), video.getYoutubeId())
                && video.getThumbnailUrl() != null && video.getThumbnailUrl().startsWith(YT_BILD)) {
            video.setThumbnailUrl(null);
        }
        fillThumbnail(video);
        fillPlaylistThumbnail(video);
        return ResponseEntity.ok(videoRepository.save(video));
    }

    /** Video löschen - nur Vorstand/Admin */
    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('BOARD', 'ADMIN')")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        if (!videoRepository.existsById(id)) return ResponseEntity.notFound().build();
        videoRepository.deleteById(id);
        return ResponseEntity.noContent().build();
    }
}
