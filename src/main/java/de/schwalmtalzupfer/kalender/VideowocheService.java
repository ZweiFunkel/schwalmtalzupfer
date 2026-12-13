package de.schwalmtalzupfer.kalender;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Nach den Winterferien (in NRW: Weihnachtsferien) wird im Unterricht das Konzert geschaut: an den ersten
 * fuenf Werktagen nach den Ferien. Dafuer werden ganz normale Kalendertermine angelegt, damit man sie im
 * Admin absagen, verschieben oder loeschen kann. Pro Ferien nur einmal (Merker an den Schulferien), sonst
 * kaeme ein geloeschter oder verschobener Termin immer wieder.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class VideowocheService {

    static final String TITEL = "Videowoche: Konzert schauen (keine Gitarre nötig)";
    static final String BESCHREIBUNG = "In dieser Woche schauen wir im Unterricht das Konzert. Ihr braucht KEINE Gitarre.";

    private final SchulferienRepository schulferienRepository;
    private final KalenderTerminRepository terminRepository;

    public record Block(LocalDate start, LocalDate ende) {}

    /** Die ersten fuenf Werktage nach den Ferien; bei Start mitten in der Woche zwei Bloecke um das Wochenende. */
    static List<Block> bloecke(LocalDate letzterFerientag) {
        List<Block> bloecke = new ArrayList<>();
        int werktage = 0;
        LocalDate start = null;
        for (LocalDate tag = letzterFerientag.plusDays(1); werktage < 5; tag = tag.plusDays(1)) {
            if (tag.getDayOfWeek() == DayOfWeek.SATURDAY || tag.getDayOfWeek() == DayOfWeek.SUNDAY) continue;
            werktage++;
            if (start == null) start = tag;
            if (tag.getDayOfWeek() == DayOfWeek.FRIDAY || werktage == 5) {
                bloecke.add(new Block(start, tag));
                start = null;
            }
        }
        return bloecke;
    }

    static boolean istWinterferien(Schulferien ferien) {
        String name = ferien.getName().toLowerCase(Locale.ROOT);
        return name.contains("weihnacht") || name.contains("winter");
    }

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void anlegen() {
        LocalDate heute = LocalDate.now(ZoneId.of("Europe/Berlin"));
        for (Schulferien ferien : schulferienRepository.findAll()) {
            if (Boolean.TRUE.equals(ferien.getVideowocheAngelegt()) || !istWinterferien(ferien)) continue;
            List<Block> bloecke = bloecke(ferien.getEndDatum());
            if (bloecke.get(bloecke.size() - 1).ende().isBefore(heute)) continue;

            for (Block block : bloecke) {
                terminRepository.save(KalenderTermin.builder()
                        .titel(TITEL)
                        .beschreibung(BESCHREIBUNG)
                        .startDatum(block.start())
                        .endDatum(block.start().equals(block.ende()) ? null : block.ende())
                        .build());
            }
            ferien.setVideowocheAngelegt(true);
            schulferienRepository.save(ferien);
            log.info("Videowoche nach '{}' im Kalender angelegt.", ferien.getName());
        }
    }
}
