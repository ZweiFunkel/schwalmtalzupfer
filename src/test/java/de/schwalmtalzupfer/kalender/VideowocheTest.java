package de.schwalmtalzupfer.kalender;
import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
class VideowocheTest {
    private static VideowocheService.Block block(String start, String ende) {
        return new VideowocheService.Block(LocalDate.parse(start), LocalDate.parse(ende));
    }
    @Test void startMidWeekIsSplitAroundTheWeekend() {
        assertEquals(List.of(block("2027-01-07", "2027-01-08"), block("2027-01-11", "2027-01-13")),
                VideowocheService.bloecke(LocalDate.of(2027, 1, 6)));
    }
    @Test void holidaysEndingFridayGiveOneFullWeek() {
        assertEquals(List.of(block("2028-01-10", "2028-01-14")), VideowocheService.bloecke(LocalDate.of(2028, 1, 7)));
    }
}
