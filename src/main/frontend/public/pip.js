// Player im Bild-in-Bild-Fenster. Eine eigene Seite ist noetig: ein YouTube-Frame direkt im
// leeren Extra-Fenster schickt keinen Referrer mit und YouTube verweigert dann die Wiedergabe.
(function () {
  var query = new URLSearchParams(location.search)
  var ids = (query.get('v') || '').split(',').filter(function (id) { return /^[\w-]{11}$/.test(id) })
  if (!ids.length) return
  window.onYouTubeIframeAPIReady = function () {
    var vars = { autoplay: 1, rel: 0, start: Number(query.get('t')) || 0, origin: location.origin }
    // Eine leere Liste meldet YouTube als "Video nicht verfuegbar"
    if (ids.length > 1) vars.playlist = ids.slice(1).join(',')
    var player = new YT.Player('player', {
      videoId: ids[0],
      host: 'https://www.youtube-nocookie.com',
      playerVars: vars,
    })
    // Stand an die Hauptseite melden, damit es dort an derselben Stelle weitergeht
    setInterval(function () {
      if (!player.getVideoData || !player.getCurrentTime) return
      parent.postMessage({ pip: player.getVideoData().video_id, t: player.getCurrentTime() }, location.origin)
    }, 1000)
  }
  var script = document.createElement('script')
  script.src = 'https://www.youtube.com/iframe_api'
  document.head.appendChild(script)
})()
