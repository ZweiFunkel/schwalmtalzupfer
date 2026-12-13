package de.schwalmtalzupfer.kalender;

import de.schwalmtalzupfer.search.SearchController;
import de.schwalmtalzupfer.search.StorageSearchService;
import de.schwalmtalzupfer.video.Video;
import de.schwalmtalzupfer.video.VideoController;
import de.schwalmtalzupfer.video.VideoRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;

/**
 * Neue Veroeffentlichungen (Videos, Bilder-Ordner) als Kalendereintraege. Wird bei jeder Anfrage berechnet
 * und nur im internen Kalender ausgeliefert - nie im oeffentlichen ICS-Export.
 */
@Service
@RequiredArgsConstructor
public class ReleaseTermine {

    private static final ZoneId BERLIN = ZoneId.of("Europe/Berlin");

    private final VideoRepository videoRepository;
    private final StorageSearchService storage;

    public List<Map<String, Object>> zwischen(LocalDate von, LocalDate bis) {
        List<Map<String, Object>> ergebnis = new ArrayList<>();
        videos(ergebnis, von, bis);
        bilder(ergebnis, von, bis);
        return ergebnis;
    }

    private void videos(List<Map<String, Object>> ergebnis, LocalDate von, LocalDate bis) {
        for (Video v : videoRepository.findAllByOrderByPositionAscTitleAsc()) {
            boolean ohneLink = v.getYoutubeId() == null || v.getYoutubeId().isBlank();
            // Terminierte Videos stehen auch ohne Link schon im Kalender (Teaser wie auf der Videoseite)
            if (ohneLink && (v.getReleaseAt() == null || v.getReleaseAt().isBefore(LocalDateTime.now(BERLIN)))) continue;
            LocalDateTime stamp = v.getReleaseAt() != null ? v.getReleaseAt() : v.getCreatedAt();
            if (stamp == null) continue;
            LocalDate tag = stamp.toLocalDate();
            if (tag.isBefore(von) || tag.isAfter(bis)) continue;
            boolean frei = VideoController.isReleased(v);
            // Vor der Freigabe nur Titel und Termin, wie auf der Videoseite
            String link = !frei ? "/intern/videos"
                    : "PLAYLIST".equals(v.getType()) ? SearchController.playlistHref(v)
                    : "/intern/videos?video=" + v.getYoutubeId();
            Map<String, Object> eintrag = eintrag("release-video-" + v.getId(), (frei ? "Neues Video: " : "Demnächst: ") + v.getTitle(), tag, link);
            if (!frei) eintrag.put("uhrzeitVon", stamp.toLocalTime().withSecond(0).withNano(0).toString());
            ergebnis.add(eintrag);
        }
    }

    private void bilder(List<Map<String, Object>> ergebnis, LocalDate von, LocalDate bis) {
        // Pro Tag und Galerie ein Eintrag, damit ein grosser Upload nicht den Kalender flutet
        for (StorageSearchService.NeueBilder neu : storage.neueBilder()) {
            LocalDate tag = neu.seit().atZone(BERLIN).toLocalDate();
            if (tag.isBefore(von) || tag.isAfter(bis)) continue;
            ergebnis.add(eintrag("release-bilder-" + neu.route() + "-" + tag, titel(neu), tag, neu.href()));
        }
    }

    private static String titel(StorageSearchService.NeueBilder neu) {
        String namen = String.join(", ", neu.ordner().subList(0, Math.min(3, neu.ordner().size())));
        if (neu.ordner().size() > 3) namen += " (+" + (neu.ordner().size() - 3) + ")";
        return "Neue Bilder: " + namen;
    }

    private static Map<String, Object> eintrag(String id, String titel, LocalDate tag, String link) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", id);
        map.put("titel", titel);
        map.put("kategorie", "sonstige");
        map.put("startDatum", tag.toString());
        for (String leer : new String[]{"endDatum", "uhrzeitVon", "uhrzeitBis", "ort", "beschreibung", "interneInfos", "absageGrund", "gitarrengruppeId"}) {
            map.put(leer, null);
        }
        map.put("abgesagt", false);
        map.put("istUnterricht", false);
        map.put("generiert", false);
        map.put("link", link);
        return map;
    }
}
