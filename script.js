
const searchInput = document.getElementById("searchInput");
const searchForm = document.getElementById("searchForm");
const resultsContainer = document.getElementById("results");
const favoriteResults = document.getElementById("favoriteResults");
const recentResults = document.getElementById("recentResults");

const nowPlayingPanel = document.getElementById("nowPlayingPanel");
const nowPlayingTitle = document.getElementById("nowPlayingTitle");
const nowPlayingArtist = document.getElementById("nowPlayingArtist");
const nowPlayingCover = document.getElementById("nowPlayingCover");
const nowPlayingBackground = document.getElementById("nowPlayingBackground");

const playerArt = document.getElementById("playerArt");
const playerTitle = document.getElementById("playerTitle");
const playerArtist = document.getElementById("playerArtist");
const playerStatus = document.getElementById("playerStatus");

let songs = [];
let visibleSongs = [];
let activeQueue = [];
let currentIndex = -1;
let currentFilter = "";
let player = null;
let playerReady = false;
let pendingVideoId = null;

function readStorage(key) {
    try {
        const value = JSON.parse(localStorage.getItem(key) || "[]");
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
}

let favorites = readStorage("vibeoraFavorites");
let history = readStorage("vibeoraHistory");


// YOUTUBE PLAYER

window.onYouTubeIframeAPIReady = function () {
    player = new YT.Player("youtubePlayer", {
        width: "100%",
        height: "100%",
        playerVars: {
            autoplay: 1,
            controls: 1,
            rel: 0,
            playsinline: 1
        },
        events: {
            onReady: function () {
                playerReady = true;

                if (pendingVideoId) {
                    player.loadVideoById(pendingVideoId);
                    pendingVideoId = null;
                }
            },

            onStateChange: function (event) {
                if (event.data === YT.PlayerState.PLAYING) {
                    playerStatus.textContent = "Now playing";
                    document.getElementById("playPauseButton").textContent = "Ⅱ";
                }

                if (event.data === YT.PlayerState.PAUSED) {
                    playerStatus.textContent = "Paused";
                    document.getElementById("playPauseButton").textContent = "▶";
                }

                if (event.data === YT.PlayerState.ENDED) {
                    playerStatus.textContent = "Playing next song...";
                    playNextSong();
                }
            },

            onError: function () {
                playerStatus.textContent =
                    "This video is unavailable. Try the next song.";
            }
        }
    });
};


// SEARCH

searchForm.addEventListener("submit", function (event) {
    event.preventDefault();
    currentFilter = "";
    updateFilterButtons();
    searchSongs(searchInput.value);
});

async function searchSongs(query) {
    if (!query.trim()) return;

    searchInput.value = query;
    resultsContainer.innerHTML = `
        <div class="skeleton"></div>
        <div class="skeleton"></div>
        <div class="skeleton"></div>
        <div class="skeleton"></div>
    `;

    document.getElementById("sectionTitle").textContent = "Searching...";
    document.getElementById("resultCount").textContent = "Finding music for you.";

    try {
        const response = await fetch(
            `/api/search?q=${encodeURIComponent(query.trim())}`
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Search failed.");
        }

        songs = Array.isArray(data) ? data : [];
        currentIndex = -1;

        applyFilter();

    } catch (error) {
        resultsContainer.innerHTML =
            `<p class="error-message">${escapeHTML(error.message)}</p>`;

        document.getElementById("sectionTitle").textContent =
            "Something went wrong";

        document.getElementById("resultCount").textContent =
            "Please try searching again.";
    }
}


// LANGUAGE FILTER

function applyFilter() {
    if (currentFilter === "Telugu") {
        visibleSongs = songs.filter(song =>
            /telugu|tollywood/i.test(song.title + " " + song.artist)
        );
    } else if (currentFilter === "English") {
        visibleSongs = songs.filter(song =>
            !/telugu|tollywood/i.test(song.title + " " + song.artist)
        );
    } else {
        visibleSongs = [...songs];
    }

    activeQueue = [...visibleSongs];

    document.getElementById("sectionTitle").textContent =
        currentFilter ? `${currentFilter} music` : "Made for your ears";

    document.getElementById("resultCount").textContent =
        `${visibleSongs.length} songs found`;

    renderSongs(visibleSongs, resultsContainer);
}

document.querySelectorAll(".filter-chip").forEach(button => {
    button.addEventListener("click", function () {
        currentFilter = button.dataset.language;
        updateFilterButtons();
        applyFilter();
    });
});

function updateFilterButtons() {
    document.querySelectorAll(".filter-chip").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.language === currentFilter
        );
    });
}


// SONG CARDS

function renderSongs(songList, container) {
    if (!songList.length) {
        container.innerHTML =
            `<p class="empty-message">Nothing here yet. Search for some music to get started.</p>`;
        return;
    }

    container.innerHTML = songList.map(song => {
        const isFavorite = favorites.some(
            item => item.videoId === song.videoId
        );

        return `
            <article class="song-card">
                <div class="song-art-wrap">
                    <img
                        class="song-art"
                        src="${escapeHTML(song.thumbnail)}"
                        alt="${escapeHTML(song.title)}"
                        loading="lazy"
                    >

                    <button
                        class="favorite-button ${isFavorite ? "is-favorite" : ""}"
                        data-favorite="${escapeHTML(song.videoId)}"
                        aria-label="Toggle favorite"
                    >${isFavorite ? "♥" : "♡"}</button>

                    <button
                        class="song-play"
                        data-play="${escapeHTML(song.videoId)}"
                        aria-label="Play song"
                    >▶</button>
                </div>

                <div class="song-info">
                    <h3>${escapeHTML(song.title)}</h3>
                    <p>${escapeHTML(song.artist)}</p>
                </div>
            </article>
        `;
    }).join("");
}


// CARD CLICK EVENTS

document.addEventListener("click", function (event) {
    const playButton = event.target.closest("[data-play]");
    const favoriteButton = event.target.closest("[data-favorite]");

    if (playButton) {
        const videoId = playButton.dataset.play;
        const source = playButton.closest(".song-grid");

        let queue = songs;

        if (source === favoriteResults) {
            queue = favorites;
        } else if (source === recentResults) {
            queue = history;
        } else {
            queue = visibleSongs;
        }

        const index = queue.findIndex(song => song.videoId === videoId);

        if (index !== -1) {
            activeQueue = [...queue];
            currentIndex = index;
            playSong(activeQueue[currentIndex]);
        }
    }

    if (favoriteButton) {
        toggleFavorite(favoriteButton.dataset.favorite);
    }
});


// PLAYBACK

function playSong(song) {
    if (!song) return;

    nowPlayingPanel.classList.add("open");

    nowPlayingTitle.textContent = song.title;
    nowPlayingArtist.textContent = song.artist;
    nowPlayingCover.src = song.thumbnail;
    playerArt.src = song.thumbnail;

    playerTitle.textContent = song.title;
    playerArtist.textContent = song.artist;

    nowPlayingBackground.style.backgroundImage =
        `url("${song.thumbnail}")`;

    playerStatus.textContent = "Loading song...";

    document.getElementById("queueLabel").textContent =
        `Song ${currentIndex + 1} of ${activeQueue.length} in your queue.`;

    if (playerReady && player) {
        player.loadVideoById(song.videoId);
    } else {
        pendingVideoId = song.videoId;
        playerStatus.textContent = "Preparing YouTube player...";
    }

    saveToHistory(song);
    updateHistory();
}

function playNextSong() {
    if (!activeQueue.length || currentIndex < 0) return;

    if (currentIndex < activeQueue.length - 1) {
        currentIndex++;
        playSong(activeQueue[currentIndex]);
    } else {
        playerStatus.textContent = "End of queue";
        document.getElementById("queueLabel").textContent =
            "You've reached the end. Search for more songs to continue.";
    }
}

function playPreviousSong() {
    if (!activeQueue.length || currentIndex < 0) return;

    if (currentIndex > 0) {
        currentIndex--;
        playSong(activeQueue[currentIndex]);
    } else if (playerReady && player) {
        player.seekTo(0, true);
        player.playVideo();
    }
}

document.getElementById("nextButton").addEventListener(
    "click",
    playNextSong
);

document.getElementById("previousButton").addEventListener(
    "click",
    playPreviousSong
);

document.getElementById("playPauseButton").addEventListener("click", function () {
    if (!playerReady || !player) return;

    const state = player.getPlayerState();

    if (state === YT.PlayerState.PLAYING) {
        player.pauseVideo();
    } else {
        player.playVideo();
    }
});


// FAVORITES

function toggleFavorite(videoId) {
    const song =
        songs.find(item => item.videoId === videoId) ||
        history.find(item => item.videoId === videoId) ||
        favorites.find(item => item.videoId === videoId);

    if (!song) return;

    const alreadySaved = favorites.some(
        item => item.videoId === videoId
    );

    if (alreadySaved) {
        favorites = favorites.filter(
            item => item.videoId !== videoId
        );
    } else {
        favorites.unshift(song);
    }

    localStorage.setItem(
        "vibeoraFavorites",
        JSON.stringify(favorites)
    );

    updateFavorites();
    applyFilter();
}

function updateFavorites() {
    renderSongs(favorites, favoriteResults);
}


// RECENTLY PLAYED

function saveToHistory(song) {
    history = history.filter(
        item => item.videoId !== song.videoId
    );

    history.unshift(song);
    history = history.slice(0, 12);

    localStorage.setItem(
        "vibeoraHistory",
        JSON.stringify(history)
    );
}

function updateHistory() {
    renderSongs(history, recentResults);
}

document.getElementById("clearHistory").addEventListener("click", function () {
    history = [];
    localStorage.removeItem("vibeoraHistory");
    updateHistory();
});


// COLLECTION SEARCH

document.querySelectorAll("[data-query]").forEach(button => {
    button.addEventListener("click", function () {
        currentFilter = "";
        updateFilterButtons();
        searchSongs(button.dataset.query);

        document.getElementById("discover").scrollIntoView({
            behavior: "smooth"
        });
    });
});


// PLAYER OPEN AND CLOSE

document.getElementById("openPlayer").addEventListener("click", function () {
    nowPlayingPanel.classList.add("open");
});

document.getElementById("closePlayer").addEventListener("click", function () {
    nowPlayingPanel.classList.remove("open");
});

document.getElementById("exploreButton").addEventListener("click", function () {
    document.getElementById("discover").scrollIntoView({
        behavior: "smooth"
    });
});


// SIDEBAR NAVIGATION

document.querySelectorAll(".nav-link").forEach(link => {
    link.addEventListener("click", function () {
        document.querySelectorAll(".nav-link").forEach(item => {
            item.classList.remove("active");
        });

        link.classList.add("active");
    });
});


// SAFE TEXT FOR HTML

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];
    });
}


// INITIAL PAGE LOAD

updateFavorites();
updateHistory();
searchSongs("popular Telugu and English songs");
