package de.schwalmtalzupfer.kalender;

import de.schwalmtalzupfer.search.StorageSearchService;
import de.schwalmtalzupfer.video.Video;
import de.schwalmtalzupfer.video.VideoRepository;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReleaseTermineTest {
    @Test void scheduledVideoWithoutLinkIsListedButAnUnfinishedPastOneIsNot() {
        var repository = mock(VideoRepository.class);
        LocalDateTime kommt = LocalDateTime.now().plusDays(20).withHour(18).withMinute(0);
        when(repository.findAllByOrderByPositionAscTitleAsc()).thenReturn(List.of(
                Video.builder().title("Kommt").type("PLAYLIST").youtubeId("").releaseAt(kommt).build(),
                Video.builder().title("Liegengeblieben").type("VIDEO").releaseAt(LocalDateTime.now().minusDays(3)).build()));

        var termine = new ReleaseTermine(repository, mock(StorageSearchService.class))
                .zwischen(LocalDate.now().minusDays(10), LocalDate.now().plusDays(40));

        assertEquals(1, termine.size());
        assertEquals("Demnächst: Kommt", termine.get(0).get("titel"));
        assertEquals("18:00", termine.get(0).get("uhrzeitVon"));
        assertEquals("/intern/videos", termine.get(0).get("link"));
    }
}
