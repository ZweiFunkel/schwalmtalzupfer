// Player im Bild-in-Bild-Fenster. Eine eigene Seite ist noetig: ein YouTube-Frame direkt im
// leeren Extra-Fenster schickt keinen Referrer mit und YouTube verweigert dann die Wiedergabe.
(function () {
  var query = new URLSearchParams(location.search)
  var ids = (query.get('v') || '').split(',').filter(function (id) { return /^[\w-]{11}$/.test(id) })
  if (!ids.length) return
  var index = 0

  // Lehnt der Browser das Starten mit Ton ab: stumm weiterlaufen und den Ton per Klick anbieten
  function ensurePlaying(player) {
    var state = player.getPlayerState()
    if (state === 1 || state === 3) return
    player.mute()
    player.playVideo()
    var button = document.createElement('button')
    button.textContent = 'Ton einschalten'
    button.style.cssText = 'position:fixed;left:50%;bottom:52px;transform:translateX(-50%);z-index:2;border:0;border-radius:999px;padding:9px 16px;background:#16a34a;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer'
    button.onclick = function () { player.unMute(); player.playVideo(); button.remove() }
    document.body.appendChild(button)
  }

  window.onYouTubeIframeAPIReady = function () {
    // Die Folgelieder selbst weiterschalten: mit dem playlist-Parameter beginnt YouTube
    // beim zweiten Lied statt beim uebergebenen
    var player = new YT.Player('player', {
      videoId: ids[0],
      host: 'https://www.youtube-nocookie.com',
      playerVars: { autoplay: 1, rel: 0, start: Number(query.get('t')) || 0, origin: location.origin },
      events: {
        onReady: function () {
          player.playVideo()
          setTimeout(function () { ensurePlaying(player) }, 1500)
        },
        onStateChange: function (event) {
          if (event.data === 0 && index < ids.length - 1) player.loadVideoById(ids[++index])
        },
      },
    })
    // Stand an die Hauptseite melden, damit Titel, Liste und Position dort mitlaufen
    setInterval(function () {
      if (!player.getVideoData || !player.getPlayerState) return
      var data = player.getVideoData()
      if (!data || !data.video_id) return
      parent.postMessage({ pip: data.video_id, t: player.getCurrentTime(), playing: player.getPlayerState() === 1 }, location.origin)
    }, 500)
  }
  var script = document.createElement('script')
  script.src = 'https://www.youtube.com/iframe_api'
  document.head.appendChild(script)
})()
