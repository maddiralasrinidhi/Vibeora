
// ==========================================
// VIBEORA - SUPABASE CONFIGURATION
// ==========================================

const SUPABASE_URL = "https://mmtrnhvrvenndzatkhkl.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_VzCABWY9uMYYpapubsMjrw_al8cOz2G";

const supabaseClient =
  window.supabase &&
  typeof window.supabase.createClient === "function"
    ? window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY
      )
    : null;


// ==========================================
// GLOBAL VARIABLES
// ==========================================

let currentUser = null;

let favorites = [];
let history = [];

let currentSong = null;
let player = null;
let currentResults = [];
let currentIndex = 0;

const $ = (id) => document.getElementById(id);


// ==========================================
// ACCOUNT-SPECIFIC LOCAL STORAGE
// ==========================================

function getStorageKey(type) {
  const owner = currentUser
    ? `user_${currentUser.id}`
    : "guest";

  return `vibeora_${owner}_${type}`;
}


function readStoredArray(key) {
  try {
    const value = JSON.parse(
      localStorage.getItem(key) || "[]"
    );

    return Array.isArray(value) ? value : [];

  } catch (error) {
    console.error("Could not read local data:", error);
    return [];
  }
}


function loadLocalData() {
  favorites = readStoredArray(
    getStorageKey("favorites")
  );

  history = readStoredArray(
    getStorageKey("history")
  );

  updateFavorites();
  updateHistory();
}


function saveLocalData() {
  try {
    localStorage.setItem(
      getStorageKey("favorites"),
      JSON.stringify(favorites)
    );

    localStorage.setItem(
      getStorageKey("history"),
      JSON.stringify(history)
    );

  } catch (error) {
    console.error("Could not save local data:", error);
  }
}


// ==========================================
// ACCOUNT POPUP UI
// ==========================================

function showMessage(message) {
  const el = $("accountMessage");

  if (el) {
    el.textContent = message;
  }
}


function openAccountPopup() {
  if (currentUser) return;

  const modal = $("accountModal");

  if (!modal) return;

  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  showMessage("");
}


function closeAccountPopup() {
  const modal = $("accountModal");

  if (!modal) return;

  modal.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}


function updateAccountUI() {
  const openButton = $("openAccountButton");
  const signedInArea = $("signedInArea");
  const status = $("accountStatus");
  const signOutButton = $("signOutButton");

  if (openButton) {
    openButton.hidden = !!currentUser;
  }

  if (signedInArea) {
    signedInArea.hidden = !currentUser;
  }

  if (status) {
    status.textContent = currentUser
      ? currentUser.email || "Signed in"
      : "";
  }

  if (signOutButton) {
    signOutButton.hidden = !currentUser;
  }

  if (currentUser) {
    closeAccountPopup();
  }
}


// ==========================================
// ACTIVATE USER AND LOAD THEIR DATA
// ==========================================

function activateUser(user) {
  const previousUserId = currentUser?.id || null;
  const nextUserId = user?.id || null;

  currentUser = user || null;

  updateAccountUI();

  if (previousUserId !== nextUserId) {
    loadLocalData();

    if (currentUser) {
      loadCloudData();
    }
  }
}


// ==========================================
// LOAD USER DATA FROM SUPABASE
// ==========================================

async function loadCloudData() {
  if (!supabaseClient || !currentUser) return;

  const userId = currentUser.id;

  try {
    const {
      data: favData,
      error: favError
    } = await supabaseClient
      .from("favourites")
      .select("*")
      .eq("user_id", userId);

    if (favError) {
      if (currentUser?.id === userId) {
        showMessage("Favorites error: " + favError.message);
      }

      return;
    }

    const newFavorites = (favData || []).map(row => ({
      videoId: row.video_id,
      title: row.title,
      artist: row.artist,
      thumbnail: row.thumbnail
    }));

    const {
      data: historyData,
      error: historyError
    } = await supabaseClient
      .from("listening_history")
      .select("*")
      .eq("user_id", userId)
      .order("played_at", { ascending: false });

    if (historyError) {
      if (currentUser?.id === userId) {
        showMessage("History error: " + historyError.message);
      }

      return;
    }

    // Do not apply results if the user has switched accounts.
    if (currentUser?.id !== userId) return;

    favorites = newFavorites;

    history = (historyData || []).map(row => ({
      videoId: row.video_id,
      title: row.title,
      artist: row.artist,
      thumbnail: row.thumbnail
    }));

    saveLocalData();

    updateFavorites();
    updateHistory();

  } catch (error) {
    console.error("Cloud data error:", error);

    if (currentUser?.id === userId) {
      showMessage("Could not load your saved music.");
    }
  }
}


// ==========================================
// SAVE FAVORITES TO SUPABASE
// ==========================================

async function saveFavoriteToCloud(song) {
  if (!supabaseClient || !currentUser) return;

  const userId = currentUser.id;

  const { error } = await supabaseClient
    .from("favourites")
    .upsert({
      user_id: userId,
      video_id: song.videoId,
      title: song.title,
      artist: song.artist,
      thumbnail: song.thumbnail
    }, {
      onConflict: "user_id,video_id"
    });

  if (error && currentUser?.id === userId) {
    showMessage(error.message);
  }
}


async function removeFavoriteFromCloud(videoId) {
  if (!supabaseClient || !currentUser) return;

  const userId = currentUser.id;

  const { error } = await supabaseClient
    .from("favourites")
    .delete()
    .eq("user_id", userId)
    .eq("video_id", videoId);

  if (error && currentUser?.id === userId) {
    showMessage(error.message);
  }
}


// ==========================================
// SAVE LISTENING HISTORY TO SUPABASE
// ==========================================

async function saveHistoryToCloud(song) {
  if (!supabaseClient || !currentUser) return;

  const userId = currentUser.id;

  const { error } = await supabaseClient
    .from("listening_history")
    .insert({
      user_id: userId,
      video_id: song.videoId,
      title: song.title,
      artist: song.artist,
      thumbnail: song.thumbnail
    });

  if (error && currentUser?.id === userId) {
    showMessage(error.message);
  }
}


// ==========================================
// SUPABASE AUTHENTICATION INITIALIZATION
// ==========================================

async function initializeSupabaseAuth() {
  if (!supabaseClient) {
    updateAccountUI();

    showMessage(
      "Supabase is unavailable. Check that its CDN library is loaded."
    );

    return;
  }

  try {
    const {
      data,
      error
    } = await supabaseClient.auth.getSession();

    if (error) {
      showMessage(error.message);
      return;
    }

    activateUser(data.session?.user || null);

    supabaseClient.auth.onAuthStateChange(
      (_event, session) => {
        activateUser(session?.user || null);
      }
    );

  } catch (error) {
    console.error(
      "Authentication initialization error:",
      error
    );

    showMessage(
      "Could not initialize account authentication."
    );
  }
}


// ==========================================
// SIGN UP
// ==========================================

async function handleAccountSubmit(event) {
  event.preventDefault();

  if (!supabaseClient) {
    showMessage("Supabase is not configured correctly.");
    return;
  }

  const email = $("accountEmail")?.value.trim();
  const password = $("accountPassword")?.value;

  if (!email || !password) {
    showMessage("Enter your email and password.");
    return;
  }

  if (password.length < 8) {
    showMessage(
      "Your password must contain at least 8 characters."
    );

    return;
  }

  const signupButton = $("signupMode");

  if (signupButton) {
    signupButton.disabled = true;
    signupButton.textContent = "Creating account...";
  }

  try {
    const {
      data,
      error
    } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.origin
      }
    });

    if (error) {
      showMessage(error.message);
      return;
    }

    if (data.session) {
      activateUser(data.session.user);

      showMessage("Account created successfully!");

    } else {
      showMessage(
        "Account created! Please check your email and confirm your account before logging in."
      );
    }

  } catch (error) {
    console.error("Sign-up error:", error);

    showMessage(
      "Something went wrong during sign-up."
    );

  } finally {
    if (signupButton) {
      signupButton.disabled = false;
      signupButton.textContent = "Sign Up";
    }
  }
}


// ==========================================
// LOG IN
// ==========================================

async function handleLogin() {
  if (!supabaseClient) {
    showMessage("Supabase is not configured correctly.");
    return;
  }

  const email = $("accountEmail")?.value.trim();
  const password = $("accountPassword")?.value;

  if (!email || !password) {
    showMessage("Enter your email and password.");
    return;
  }

  const loginButton = $("loginButton");

  if (loginButton) {
    loginButton.disabled = true;
    loginButton.textContent = "Logging in...";
  }

  try {
    const {
      data,
      error
    } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      showMessage(error.message);
      return;
    }

    activateUser(data.user);

    showMessage("Logged in successfully!");

  } catch (error) {
    console.error("Login error:", error);

    showMessage(
      "Something went wrong during login."
    );

  } finally {
    if (loginButton) {
      loginButton.disabled = false;
      loginButton.textContent = "Log In";
    }
  }
}


// ==========================================
// GOOGLE SIGN IN
// ==========================================

async function handleGoogleLogin() {
  if (!supabaseClient) {
    showMessage("Supabase is not configured correctly.");
    return;
  }

  const googleButton = $("googleLoginButton");

  if (googleButton) {
    googleButton.disabled = true;
    googleButton.textContent = "Connecting to Google...";
  }

  try {
    const { error } =
      await supabaseClient.auth.signInWithOAuth({
        provider: "google",

        options: {
          redirectTo: window.location.origin,

          queryParams: {
            prompt: "select_account"
          }
        }
      });

    if (error) {
      showMessage(error.message);

      if (googleButton) {
        googleButton.disabled = false;
        googleButton.textContent = "Continue with Google";
      }
    }

  } catch (error) {
    console.error("Google login error:", error);

    showMessage(
      "Could not connect to Google. Please try again."
    );

    if (googleButton) {
      googleButton.disabled = false;
      googleButton.textContent = "Continue with Google";
    }
  }
}


// ==========================================
// LOG OUT
// ==========================================

async function signOut() {
  if (!supabaseClient) return;

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    showMessage(error.message);
    return;
  }

  activateUser(null);

  showMessage("Signed out successfully.");
}


// ==========================================
// SONG DATA NORMALIZATION
// ==========================================

function normalizeSong(item) {
  return {
    videoId:
      item.videoId ||
      item.id?.videoId ||
      item.id,

    title:
      item.title ||
      item.snippet?.title ||
      "Unknown title",

    artist:
      item.artist ||
      item.snippet?.channelTitle ||
      "Unknown artist",

    thumbnail:
      item.thumbnail ||
      item.snippet?.thumbnails?.medium?.url ||
      item.snippet?.thumbnails?.default?.url ||
      ""
  };
}


// ==========================================
// SEARCH SONGS
// ==========================================

async function searchSongs(query) {
  if (!query) return;

  const resultsElement = $("results");

  if (resultsElement) {
    resultsElement.textContent = "Searching...";
  }

  try {
    const response = await fetch(
      `/api/search?q=${encodeURIComponent(query)}`
    );

    if (!response.ok) {
      throw new Error("Search request failed.");
    }

    const data = await response.json();

    currentResults = (
      Array.isArray(data) ? data : data.items || []
    )
      .map(normalizeSong)
      .filter(song => song.videoId);

    renderResults(currentResults);

  } catch (error) {
    if (resultsElement) {
      resultsElement.textContent =
        "Could not load songs. Check that the Vibeora server is running.";
    }

    console.error(error);
  }
}


// ==========================================
// DISPLAY SEARCH RESULTS
// ==========================================

function renderResults(songs) {
  const container = $("results");

  if (!container) return;

  container.innerHTML = "";

  if (!songs.length) {
    container.textContent = "No songs found.";
    return;
  }

  songs.forEach(song => {
    const card = createSongCard(song);

    container.appendChild(card);
  });
}


// ==========================================
// CREATE SONG CARDS
// ==========================================

function createSongCard(song) {
  const card = document.createElement("div");

  card.className = "song-card";

  const image = document.createElement("img");

  image.src = song.thumbnail;
  image.alt = song.title;

  const title = document.createElement("h3");

  title.textContent = song.title;

  const artist = document.createElement("p");

  artist.textContent = song.artist;

  const playButton = document.createElement("button");

  playButton.textContent = "Play";

  playButton.addEventListener("click", () => {
    playSong(song);
  });

  const favoriteButton = document.createElement("button");

  favoriteButton.textContent = isFavorite(song.videoId)
    ? "♥ Remove Favorite"
    : "♡ Favorite";

  favoriteButton.addEventListener("click", async () => {
    await toggleFavorite(song);

    favoriteButton.textContent = isFavorite(song.videoId)
      ? "♥ Remove Favorite"
      : "♡ Favorite";
  });

  card.append(
    image,
    title,
    artist,
    playButton,
    favoriteButton
  );

  return card;
}


// ==========================================
// FAVORITES
// ==========================================

function isFavorite(videoId) {
  return favorites.some(
    song => song.videoId === videoId
  );
}


async function toggleFavorite(song) {
  if (isFavorite(song.videoId)) {
    favorites = favorites.filter(
      item => item.videoId !== song.videoId
    );

    saveLocalData();

    updateFavorites();

    await removeFavoriteFromCloud(song.videoId);

  } else {
    favorites.unshift(song);

    saveLocalData();

    updateFavorites();

    await saveFavoriteToCloud(song);
  }
}


function updateFavorites() {
  const container = $("favoriteResults");

  if (!container) return;

  container.innerHTML = "";

  if (!favorites.length) {
    container.textContent =
      "Your favorite songs will appear here.";

    return;
  }

  favorites.forEach(song => {
    container.appendChild(createSongCard(song));
  });
}


// ==========================================
// LISTENING HISTORY
// ==========================================

async function saveToHistory(song) {
  history = history.filter(
    item => item.videoId !== song.videoId
  );

  history.unshift(song);

  history = history.slice(0, 50);

  saveLocalData();

  updateHistory();

  await saveHistoryToCloud(song);
}


function updateHistory() {
  const container = $("recentResults");

  if (!container) return;

  container.innerHTML = "";

  if (!history.length) {
    container.textContent =
      "Your listening history will appear here.";

    return;
  }

  history.forEach(song => {
    container.appendChild(createSongCard(song));
  });
}


// ==========================================
// MUSIC PLAYER
// ==========================================

function playSong(song) {
  currentSong = song;

  currentIndex = currentResults.findIndex(
    item => item.videoId === song.videoId
  );

  if (
    player &&
    typeof player.loadVideoById === "function"
  ) {
    player.loadVideoById(song.videoId);
  }

  const title = $("playerTitle");

  if (title) {
    title.textContent = song.title;
  }

  const artist = $("playerArtist");

  if (artist) {
    artist.textContent = song.artist;
  }

  saveToHistory(song);
}


function nextSong() {
  if (!currentResults.length) return;

  currentIndex =
    (currentIndex + 1) % currentResults.length;

  playSong(currentResults[currentIndex]);
}


function previousSong() {
  if (!currentResults.length) return;

  currentIndex =
    (currentIndex - 1 + currentResults.length) %
    currentResults.length;

  playSong(currentResults[currentIndex]);
}


// ==========================================
// YOUTUBE IFRAME PLAYER
// ==========================================

window.onYouTubeIframeAPIReady = function () {
  const playerElement = $("youtubePlayer");

  if (!playerElement || !window.YT) return;

  player = new YT.Player("youtubePlayer", {
    height: "0",
    width: "0",
    videoId: "",

    playerVars: {
      playsinline: 1
    }
  });
};


// ==========================================
// INITIALIZE VIBEORA
// ==========================================

document.addEventListener("DOMContentLoaded", () => {

  // Load guest data first.
  loadLocalData();

  updateAccountUI();


  // ========================================
  // SEARCH FORM
  // ========================================

  const searchForm = $("searchForm");

  if (searchForm) {
    searchForm.addEventListener("submit", event => {
      event.preventDefault();

      searchSongs(
        $("searchInput")?.value.trim()
      );
    });
  }


  // ========================================
  // ACCOUNT POPUP
  // ========================================

  $("openAccountButton")?.addEventListener(
    "click",
    openAccountPopup
  );

  $("closeAccountButton")?.addEventListener(
    "click",
    closeAccountPopup
  );

  $("accountBackdrop")?.addEventListener(
    "click",
    closeAccountPopup
  );

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeAccountPopup();
    }
  });


  // ========================================
  // SIGN-UP FORM
  // ========================================

  const accountForm = $("accountForm");

  if (accountForm) {
    accountForm.addEventListener(
      "submit",
      handleAccountSubmit
    );
  }


  // ========================================
  // LOGIN BUTTON
  // ========================================

  const loginButton = $("loginButton");

  if (loginButton) {
    loginButton.addEventListener(
      "click",
      handleLogin
    );
  }


  // ========================================
  // GOOGLE LOGIN BUTTON
  // ========================================

  $("googleLoginButton")?.addEventListener(
    "click",
    handleGoogleLogin
  );


  // ========================================
  // SIGN-OUT BUTTON
  // ========================================

  const signOutButton = $("signOutButton");

  if (signOutButton) {
    signOutButton.addEventListener(
      "click",
      signOut
    );
  }


  // ========================================
  // NEXT SONG
  // ========================================

  const nextButton = $("nextButton");

  if (nextButton) {
    nextButton.addEventListener(
      "click",
      nextSong
    );
  }


  // ========================================
  // PREVIOUS SONG
  // ========================================

  const previousButton = $("previousButton");

  if (previousButton) {
    previousButton.addEventListener(
      "click",
      previousSong
    );
  }


  // ========================================
  // INITIALIZE SUPABASE
  // ========================================

  initializeSupabaseAuth();

});
