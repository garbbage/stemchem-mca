const lessonDialog = document.getElementById("lessonDialog");
const toast = document.getElementById("toast");
const authScreen = document.getElementById("authScreen");
const appShell = document.getElementById("appShell");
const authForm = document.getElementById("authForm");
const authPasswordInput = document.getElementById("authPassword");
const authFeedback = document.getElementById("authFeedback");
let currentProfile = null;
const defaultAvatar = "icons/Profile (Blue).png";
const presetAvatars = [
    "icons/Profile (Blue).png",
    "icons/Profile (Green).png",
    "icons/Profile (Orange).png",
    "icons/Profile (Pink).png",
    "icons/Profile (Purple).png",
    "icons/Profile (Red).png"
];
const avatarPresetPaths = new Map([
    ["preset:blue", presetAvatars[0]],
    ["preset:green", presetAvatars[1]],
    ["preset:orange", presetAvatars[2]],
    ["preset:pink", presetAvatars[3]],
    ["preset:purple", presetAvatars[4]],
    ["preset:red", presetAvatars[5]]
]);
const avatarPathByPreset = new Map([...avatarPresetPaths].map(([path, source]) => [source, path]));
const topicDetails = [
    { title: "Measurements", icon: "📏", description: "Measure matter and make every digit count." },
    { title: "Atomic Structure", icon: "⚛", description: "Explore the particles inside every atom." },
    { title: "Periodic Table", icon: "🧩", description: "Spot patterns in the elements." },
    { title: "Chemical Bonding", icon: "🔗", description: "Discover how atoms join together." },
    { title: "Intermolecular Forces (IMF)", key: "IMF", icon: "🧲", description: "Explore attractions between molecules." },
    { title: "States of Matter", icon: "🫧", description: "Compare solids, liquids, gases, and more." },
    { title: "Chemical Equations", icon: "🧮", description: "Read and balance the language of reactions." },
    { title: "Chemical Reactions", icon: "✨", description: "Recognize how substances transform." },
    { title: "Gas Laws", icon: "🎈", description: "Connect gas pressure, volume, and temperature." },
    { title: "Solutions", icon: "🧪", description: "Learn how solutes mix into solvents." },
    { title: "Acids and Bases", icon: "🧫", description: "Compare pH, acids, bases, and neutralization." },
    { title: "Thermochemistry", icon: "🌡️", description: "Track heat and energy in chemical change." },
    { title: "General Chemistry", icon: "🔬", description: "Bring the course together in a mixed review." }
];
const topicNames = TOPICS;
const topicNameMap = new Map(topicDetails.map((topic) => [topic.key || topic.title, topic]));
const wordLabelMap = {
    significantfigures: "Significant figures",
    atomicnumber: "Atomic number",
    atomicmass: "Atomic mass",
    periodictable: "Periodic table",
    alkalimetals: "Alkali metals",
    transitionmetals: "Transition metals",
    noblegas: "Noble gas",
    strongacid: "Strong acid",
    diproticacid: "Diprotic acid",
    actualyield: "Actual yield",
    ionicbond: "Ionic bond",
    covalentbond: "Covalent bond",
    metallicbond: "Metallic bond",
    intermolecular: "Intermolecular",
    intramolecular: "Intramolecular",
    boyleslaw: "Boyle’s law",
    charlesslaw: "Charles’s law",
    combinedgaslaw: "Combined gas law",
    idealgaslaw: "Ideal gas law",
    limitingreagent: "Limiting reagent",
    theoreticalyield: "Theoretical yield",
    singledisplacement: "Single displacement",
    doubledisplacement: "Double displacement",
    dipoledipole: "Dipole-dipole",
    londondispersion: "London dispersion",
    ph: "pH"
};
let toastTimer;
let totalXp = 0;
let dailyXp = 0;
let gameXpMultiplier = 1.0;
let completedTopics = [];
let activityDates = [];
let learningProgress = {};
let adminStudents = [];
let adminRosterRefreshTimer = null;
let adminRosterLoading = false;
let noticeBoardItems = [];
let screenTimeTotal = 0;
let screenTimeTracker = null;
let flashcardState = { words: [], index: 0, topic: "" };
let quizState = null;
let currentDictionaryLessonIndex = 0;
let extendedDefinitionsEnabled = false;
let dictionaryLessons = [];
let homeSpotlightTopic = "Measurements";
let homeSpotlightIndex = 0;

function getDictionaryStorageKey(profileId) {
    return `stemchem-extended-definitions-${profileId}`;
}

function loadExtendedDefinitionsPreference() {
    if (!currentProfile) return false;
    try {
        const saved = window.localStorage.getItem(getDictionaryStorageKey(currentProfile.id));
        return saved === "true";
    } catch (error) {
        console.warn("Could not read extended definitions preference.", error);
        return false;
    }
}

function saveExtendedDefinitionsPreference(value) {
    if (!currentProfile) return;
    try {
        window.localStorage.setItem(getDictionaryStorageKey(currentProfile.id), String(value));
    } catch (error) {
        console.warn("Could not save extended definitions preference.", error);
    }
}

function getDictionarySource() {
    const extra = Array.isArray(window.DICTIONARY_EXTRA_ENTRIES)
        ? window.DICTIONARY_EXTRA_ENTRIES.filter((entry) => entry && entry.word && entry.clue)
        : [];
    return [...wordBank, ...extra];
}

function getDictionaryLessons() {
    const lessons = [];
    const seen = new Set();
    for (const entry of getDictionarySource()) {
        if (entry.topic && !seen.has(entry.topic)) {
            seen.add(entry.topic);
            lessons.push(entry.topic);
        }
    }
    return lessons;
}

function getDictionaryEntriesForLesson(topic, searchTerm = "") {
    const query = searchTerm.trim().toLocaleLowerCase();
    return getDictionarySource().filter((entry) => {
        if (!query && entry.topic !== topic) return false;
        const label = entry.title || formatWord(entry.word);
        const clue = getClue(entry);
        const definition = entry.extendedDefinition || clue;
        const formula = entry.formula || {};
        const formulaText = [
            ...(Array.isArray(formula.equations) ? formula.equations : []),
            ...(Array.isArray(formula.explanation) ? formula.explanation : []),
            ...(Array.isArray(formula.procedure) ? formula.procedure : [])
        ].join(" ");
        return `${entry.word} ${label} ${entry.topic} ${clue} ${definition} ${formulaText}`
            .toLocaleLowerCase()
            .includes(query);
    });
}

function renderDictionaryByLesson(searchTerm = "") {
    if (dictionaryLessons.length === 0) {
        document.getElementById("dictionaryList").replaceChildren();
        document.getElementById("dictionaryResultCount").textContent = "0 terms";
        return;
    }
    const query = searchTerm.trim();
    const topic = dictionaryLessons[currentDictionaryLessonIndex];
    const matches = getDictionaryEntriesForLesson(topic, query);
    const list = document.getElementById("dictionaryList");
    list.replaceChildren();
    document.getElementById("dictionaryResultCount").textContent = query
        ? `${matches.length} matching term${matches.length === 1 ? "" : "s"}`
        : `${matches.length} term${matches.length === 1 ? "" : "s"}`;
    document.getElementById("dictionaryCurrentLesson").textContent = query
        ? `Search results across all ${dictionaryLessons.length} sections`
        : `Section ${currentDictionaryLessonIndex + 1} of ${dictionaryLessons.length} · ${topicNameMap.get(topic)?.title || topic}`;
    updateDictionaryNav(Boolean(query));

    if (!matches.length) {
        const empty = document.createElement("p");
        empty.className = "dictionary-empty";
        empty.textContent = "No matching terms. Try another search.";
        list.append(empty);
        return;
    }

    matches.forEach((entry) => {
        const card = document.createElement("article");
        card.className = "dictionary-entry";
        const term = document.createElement("h2");
        term.textContent = entry.title || formatWord(entry.word);
        const topicSpan = document.createElement("span");
        topicSpan.className = "dictionary-topic";
        topicSpan.textContent = topicNameMap.get(entry.topic)?.title || entry.topic;
        const definitionText = extendedDefinitionsEnabled && entry.extendedDefinition
            ? entry.extendedDefinition
            : getClue(entry);
        const definition = document.createElement("p");
        definition.textContent = definitionText;
        card.append(term, topicSpan, definition);
        const formula = entry.formula;
        let hasFormulaContent = false;
        [
            ["Equations", formula?.equations],
            ["Explanation", formula?.explanation],
            ["Procedure", formula?.procedure]
        ].forEach(([label, items]) => {
            if (!Array.isArray(items) || !items.length) {
                return;
            }
            hasFormulaContent = true;
        });
        if (hasFormulaContent) {
            const content = document.createElement("section");
            content.className = "dictionary-content dictionary-formula";
            const heading = document.createElement("h3");
            heading.textContent = "Formula and method";
            content.append(heading);
            [
                ["Equations", formula?.equations],
                ["Explanation", formula?.explanation],
                ["Procedure", formula?.procedure]
            ].forEach(([label, items]) => {
                if (!Array.isArray(items) || !items.length) {
                    return;
                }
                const subsection = document.createElement("div");
                subsection.className = "dictionary-formula-section";
                const subsectionTitle = document.createElement("h4");
                subsectionTitle.textContent = label;
                const listEl = document.createElement(label === "Procedure" ? "ol" : "ul");
                items.forEach((item) => {
                    const row = document.createElement("li");
                    row.textContent = item;
                    listEl.append(row);
                });
                subsection.append(subsectionTitle, listEl);
                content.append(subsection);
            });
            card.append(content);
        }
        list.append(card);
    });
}

function updateDictionaryNav(searching = false) {
    const prevButton = document.getElementById("dictionaryPrevLesson");
    const nextButton = document.getElementById("dictionaryNextLesson");
    if (prevButton) prevButton.disabled = searching || currentDictionaryLessonIndex === 0;
    if (nextButton) nextButton.disabled = searching || currentDictionaryLessonIndex >= dictionaryLessons.length - 1;
}

function todayKey(date = new Date()) {
    return date.toISOString().slice(0, 10);
}

function updateName(name) {
    document.getElementById("greetingName").textContent = name;
    document.getElementById("sidebarName").textContent = name;
    document.getElementById("profilePageName").textContent = name;
}

function updateAvatarImages(src) {
    document.querySelectorAll(".profile-avatar-image").forEach((image) => {
        image.src = src;
    });
    document.querySelectorAll(".avatar-choice").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.avatarSrc === src));
    });
}

function getAvatarStorageKey() {
    return `stemchem-avatar-${currentProfile.id}`;
}

function getSavedProfileAvatar(profileId) {
    if (typeof profileId !== "string" || !profileId) {
        return null;
    }
    try {
        const avatar = window.localStorage.getItem(`stemchem-avatar-${profileId}`);
        return presetAvatars.includes(avatar) || avatar?.startsWith("data:image/jpeg;base64,")
            ? avatar
            : null;
    } catch (error) {
        console.warn("Could not read the saved profile picture.", error);
        if (profileId === currentProfile?.id) {
            document.getElementById("avatarFeedback").textContent = "Could not load the saved profile picture on this device.";
        }
        return null;
    }
}

function loadProfileAvatar() {
    const path = currentProfile.avatar_path;
    const preset = avatarPresetPaths.get(path);
    if (preset) {
        updateAvatarImages(preset);
        return;
    }
    const localAvatar = getSavedProfileAvatar(currentProfile.id);
    if (!path || !path.startsWith("avatars/")) {
        updateAvatarImages(localAvatar || defaultAvatar);
        if (localAvatar) {
            document.getElementById("avatarFeedback").textContent =
                "This picture is only saved on this device. Choose it again or upload it to share with classmates.";
        }
        return;
    }
    updateAvatarImages(localAvatar || defaultAvatar);
    window.chemSecureApp.profileAvatarUrls([path])
        .then((urls) => {
            if (currentProfile?.avatar_path === path) {
                if (urls[path]) {
                    updateAvatarImages(urls[path]);
                } else {
                    document.getElementById("avatarFeedback").textContent =
                        "Your shared profile picture could not be loaded. Try uploading it again.";
                }
            }
        })
        .catch((error) => {
            document.getElementById("avatarFeedback").textContent = error.message;
        });
}

function createAvatarImage(file) {
    return new Promise((resolve, reject) => {
        const imageUrl = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            URL.revokeObjectURL(imageUrl);
            if (!image.naturalWidth || !image.naturalHeight) {
                reject(new Error("That image could not be opened."));
                return;
            }
            const cropSize = Math.min(image.naturalWidth, image.naturalHeight);
            const canvas = document.createElement("canvas");
            canvas.width = 256;
            canvas.height = 256;
            const context = canvas.getContext("2d");
            if (!context) {
                reject(new Error("Your browser could not process that image."));
                return;
            }
            context.drawImage(
                image,
                (image.naturalWidth - cropSize) / 2,
                (image.naturalHeight - cropSize) / 2,
                cropSize,
                cropSize,
                0,
                0,
                256,
                256
            );
            canvas.toBlob((blob) => {
                if (!blob) {
                    reject(new Error("Your browser could not prepare that picture."));
                    return;
                }
                resolve(blob);
            }, "image/jpeg", 0.85);
        };
        image.onerror = () => {
            URL.revokeObjectURL(imageUrl);
            reject(new Error("That image could not be opened."));
        };
        image.src = imageUrl;
    });
}

function updateProgress(progress) {
    totalXp = progress.total_xp || 0;
    dailyXp = progress.daily_date === todayKey() ? (progress.daily_xp || 0) : 0;
    gameXpMultiplier = Number(progress.game_xp_multiplier) || 1.0;
    completedTopics = Array.isArray(progress.completed_topics)
        ? progress.completed_topics.filter((topic) => topicNames.includes(topic))
        : [];
    if (Object.prototype.hasOwnProperty.call(progress, "learning_progress")) {
        learningProgress = progress.learning_progress && typeof progress.learning_progress === "object"
            ? progress.learning_progress
            : {};
    }
    activityDates = Array.isArray(progress.activity_dates)
        ? progress.activity_dates.map((date) => String(date).slice(0, 10))
        : [];
    window.ChemLearning.setProgress(learningProgress, completedTopics);
    updateXpDisplay();
    updateStreak();
    updateCurriculumProgress();
    renderCurriculum();
}

function showSignedOut() {
    currentProfile = null;
    totalXp = 0;
    dailyXp = 0;
    gameXpMultiplier = 1.0;
    completedTopics = [];
    activityDates = [];
    learningProgress = {};
    screenTimeTotal = 0;
    currentDictionaryLessonIndex = 0;
    extendedDefinitionsEnabled = false;
    dictionaryLessons = [];
    if (screenTimeTracker) {
        screenTimeTracker.stop();
    }
    if (adminRosterRefreshTimer !== null) {
        window.clearInterval(adminRosterRefreshTimer);
        adminRosterRefreshTimer = null;
    }
    authScreen.hidden = false;
    appShell.hidden = true;
    ["adminNavLink", "mobileAdminMenuLink", "noticeBoardNavLink",
        "mobileNoticeBoardMenuLink", "noticeAdminTools"].forEach((id) => {
        const element = document.getElementById(id);
        if (element) element.hidden = true;
    });
    const noticesList = document.getElementById("noticesList");
    if (noticesList) noticesList.replaceChildren();
    const noticeBoardFeedback = document.getElementById("noticeBoardFeedback");
    if (noticeBoardFeedback) noticeBoardFeedback.textContent = "";
    noticeBoardItems = [];
    resetNoticeForm();
    closeMobileMoreMenu();
    document.getElementById("authPassword").value = "";
    authPasswordInput.type = "password";
    const toggleAuthPassword = document.getElementById("toggleAuthPassword");
    if (toggleAuthPassword) {
        toggleAuthPassword.textContent = "Show";
        toggleAuthPassword.setAttribute("aria-pressed", "false");
        toggleAuthPassword.setAttribute("aria-label", "Show password");
    }
    document.getElementById("authUsername").value = "";
    if (window.location.hash) {
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
    document.getElementById("adminCreateForm").reset();
    document.getElementById("displayNameForm").reset();
    document.getElementById("displayNameFeedback").textContent = "";
    document.getElementById("passwordChangeForm").reset();
    document.getElementById("passwordChangeFeedback").textContent = "";
    document.getElementById("extendedDefinitionsFeedback").textContent = "";
    document.getElementById("dictionarySearch").value = "";
    document.getElementById("adminFeedback").textContent = "";
    document.getElementById("avatarFeedback").textContent = "";
    const roleBadge = document.getElementById("profileRoleBadge");
    if (roleBadge) roleBadge.hidden = true;
    adminStudents = [];
    updateAvatarImages(defaultAvatar);
    updateName("Chemist");
    window.ChemLearning.setProgress(learningProgress, completedTopics);
    updateXpDisplay();
    updateStreak();
    updateCurriculumProgress();
    renderCurriculum();
    document.getElementById("adminRosterBody").replaceChildren();
    const podium = document.getElementById("leaderboardPodium");
    if (podium) {
        podium.replaceChildren();
        podium.hidden = true;
    }
    const leaderboard = document.getElementById("leaderboardList");
    if (leaderboard) {
        leaderboard.replaceChildren();
        leaderboard.hidden = true;
    }
}

authForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!authForm.reportValidity()) {
        return;
    }

    const username = document.getElementById("authUsername").value;
    const password = authPasswordInput.value;
    const submit = document.getElementById("authSubmit");
    submit.disabled = true;
    submit.textContent = "Signing in…";
    authFeedback.textContent = "";
    try {
        await window.chemSecureApp.signIn(username, password);
    } catch (error) {
        authFeedback.textContent = error.message;
    } finally {
        submit.disabled = false;
        submit.innerHTML = 'Sign in <span aria-hidden="true">→</span>';
    }
});

function showToast(message) {
    window.clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add("visible");
    toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2800);
}

function getTopicEntries(topic) {
    if (topic === "All units") {
        return wordBank;
    }
    return wordBank.filter((entry) => entry.topic === topic && entry.word && entry.clue);
}

function getClue(entry) {
    return Array.isArray(entry.clue) ? entry.clue[0] : entry.clue;
}

function formatWord(word) {
    const normalized = String(word).toLowerCase();
    if (wordLabelMap[normalized]) {
        return wordLabelMap[normalized];
    }
    return String(word)
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function shuffle(items) {
    const result = items.slice();
    for (let index = result.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
    }
    return result;
}

function updateXpDisplay() {
    const xpPerLevel = 200;
    document.getElementById("xpCount").textContent = String(totalXp);
    const level = Math.floor(totalXp / xpPerLevel) + 1;
    const displayedLevel = Math.min(30, level);
    document.getElementById("playerLevel").textContent = String(displayedLevel);
    document.getElementById("heroLevel").textContent = String(displayedLevel);
    document.getElementById("profilePageLevel").textContent = String(displayedLevel);
    const levelProgressText = document.getElementById("profileLevelProgressText");
    const levelProgressBar = document.getElementById("profileLevelProgressBar");
    if (levelProgressText && levelProgressBar) {
        if (displayedLevel >= 30) {
            levelProgressText.textContent = "Max level reached";
            levelProgressBar.style.width = "100%";
        } else {
            const xpIntoLevel = totalXp % xpPerLevel;
            levelProgressText.textContent = `${xpIntoLevel} / ${xpPerLevel} XP to Level ${displayedLevel + 1}`;
            levelProgressBar.style.width = `${(xpIntoLevel / xpPerLevel) * 100}%`;
        }
    }
    document.getElementById("profileXp").textContent = `${totalXp.toLocaleString("en-US")} XP`;
    document.getElementById("homeMultiplier").textContent = `${gameXpMultiplier.toFixed(1)}×`;
    document.getElementById("profileMultiplier").textContent = `${gameXpMultiplier.toFixed(1)}×`;
    const score = Math.min(20, dailyXp);
    document.getElementById("goalScore").textContent = String(score);
    document.getElementById("goalProgress").style.width = `${score * 5}%`;
    document.getElementById("goalRemaining").textContent = score >= 20
        ? "Goal complete!"
        : `${20 - score} XP to go`;
}

function getScreenTimeStorageKey(userId) {
    return `stemchem-screen-time-${userId}`;
}

function formatScreenTime(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds || 0));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours > 0) {
        return `${hours} hour${hours === 1 ? "" : "s"} ${minutes} min`;
    }
    return `${minutes} min`;
}

class ScreenTimeTracker {
    constructor(userId) {
        this.userId = userId;
        this.sessionStart = null;
        this.pendingSeconds = 0;
        this.isCounting = false;
        this.inactivityTimeout = 5 * 60 * 1000;
        this.lastActivity = Date.now();
        this.saveInterval = null;
        this.inactivityCheckInterval = null;
        this.boundVisibilityChange = this.onVisibilityChange.bind(this);
        this.boundActivity = this.onActivity.bind(this);
        this.boundBlur = () => { this.lastActivity = Date.now(); };
        this.boundBeforeUnload = this.onBeforeUnload.bind(this);
        this.start();
    }

    start() {
        document.addEventListener("visibilitychange", this.boundVisibilityChange, false);
        window.addEventListener("focus", this.boundActivity, false);
        window.addEventListener("blur", this.boundBlur, false);
        const activityEvents = ["mousemove", "keydown", "scroll", "click", "touchstart"];
        activityEvents.forEach((event) => {
            document.addEventListener(event, this.boundActivity, true);
        });
        this.inactivityCheckInterval = setInterval(() => this.checkInactivity(), 30000);
        this.saveInterval = setInterval(() => this.saveToServer(), 60000);
        window.addEventListener("beforeunload", this.boundBeforeUnload, false);
        this.resume();
    }

    stop() {
        this.pause();
        document.removeEventListener("visibilitychange", this.boundVisibilityChange, false);
        window.removeEventListener("focus", this.boundActivity, false);
        window.removeEventListener("blur", this.boundBlur, false);
        const activityEvents = ["mousemove", "keydown", "scroll", "click", "touchstart"];
        activityEvents.forEach((event) => {
            document.removeEventListener(event, this.boundActivity, true);
        });
        if (this.inactivityCheckInterval) {
            clearInterval(this.inactivityCheckInterval);
            this.inactivityCheckInterval = null;
        }
        if (this.saveInterval) {
            clearInterval(this.saveInterval);
            this.saveInterval = null;
        }
        window.removeEventListener("beforeunload", this.boundBeforeUnload, false);
        screenTimeTracker = null;
    }

    onVisibilityChange() {
        if (document.hidden) {
            this.pause();
        } else {
            this.resume();
        }
    }

    onActivity() {
        this.lastActivity = Date.now();
        if (!this.isCounting) {
            this.resume();
        }
    }

    checkInactivity() {
        if (this.isCounting && Date.now() - this.lastActivity > this.inactivityTimeout) {
            this.pause();
        }
    }

    resume() {
        if (this.isCounting) return;
        this.isCounting = true;
        this.sessionStart = Date.now();
    }

    pause() {
        if (!this.isCounting) return;
        this.isCounting = false;
        if (this.sessionStart) {
            this.pendingSeconds += Math.floor((Date.now() - this.sessionStart) / 1000);
            this.sessionStart = null;
        }
        // Persist combined total to localStorage so screen time survives page refresh
        const total = screenTimeTotal + this.pendingSeconds;
        try {
            window.localStorage.setItem(getScreenTimeStorageKey(this.userId), String(total));
        } catch (error) {
            console.warn("Could not save screen time to localStorage.", error);
        }
        updateScreenTimeDisplay();
    }

    tickLocal() {
        if (this.sessionStart) {
            this.pendingSeconds += Math.floor((Date.now() - this.sessionStart) / 1000);
            this.sessionStart = Date.now();
        }
        return this.pendingSeconds;
    }

    async saveToServer() {
        const toSave = this.tickLocal();
        if (toSave > 0 && this.userId) {
            try {
                await window.chemSecureApp.saveScreenTime(toSave);
                screenTimeTotal += toSave;
                this.pendingSeconds = 0;
                try {
                    window.localStorage.setItem(getScreenTimeStorageKey(this.userId), String(screenTimeTotal));
                } catch (error) {
                    console.warn("Could not save screen time to localStorage.", error);
                }
                updateScreenTimeDisplay();
            } catch (error) {
                console.warn("Could not save screen time to server.", error);
                // localStorage already updated by pause(); pendingSeconds kept for retry
            }
        }
    }

    onBeforeUnload() {
        this.pause();
        // Note: navigator.sendBeacon cannot include auth headers,
        // so we rely on the periodic 60-second saves to persist data.
        // Unsaved seconds on abrupt close may be lost.
    }

    getCurrentTotal() {
        let total = screenTimeTotal + this.pendingSeconds;
        if (this.isCounting && this.sessionStart) {
            total += Math.floor((Date.now() - this.sessionStart) / 1000);
        }
        return total;
    }
}

function updateScreenTimeDisplay() {
    const displayText = formatScreenTime(screenTimeTracker ? screenTimeTracker.getCurrentTotal() : screenTimeTotal);
    const profileScreenTime = document.getElementById("profileScreenTime");
    if (profileScreenTime) {
        profileScreenTime.textContent = displayText;
    }
    const adminScreenTimeCells = document.querySelectorAll(".admin-screen-time");
    adminScreenTimeCells.forEach((cell) => {
        const userId = cell.dataset.userId;
        if (userId && currentProfile && currentProfile.id === userId) {
            cell.textContent = displayText;
        }
    });
}

function getCurrentStreak() {
    const activeDates = new Set(activityDates);
    const cursor = new Date();
    if (!activeDates.has(todayKey(cursor))) {
        cursor.setUTCDate(cursor.getUTCDate() - 1);
        if (!activeDates.has(todayKey(cursor))) {
            return 0;
        }
    }

    let count = 0;
    while (activeDates.has(todayKey(cursor))) {
        count += 1;
        cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    return count;
}

function updateStreak() {
    const streak = getCurrentStreak();
    document.getElementById("streakCount").textContent = String(streak);
    document.getElementById("profileStreak").textContent = `${streak} day${streak === 1 ? "" : "s"}`;
    document.querySelector(".streak-stat img").src = streak
        ? "icons/Streak Activated.png"
        : "icons/Streak Dead.png";
    document.getElementById("streakCaption").innerHTML = streak
        ? `<strong>${streak} day${streak === 1 ? "" : "s"} in a row!</strong> Come back tomorrow to keep your streak.`
        : "Complete a lesson or game to start your streak.";

    const weekDays = document.querySelectorAll(".week-days span");
    const monday = new Date();
    monday.setUTCHours(0, 0, 0, 0);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    weekDays.forEach((day, index) => {
        const date = new Date(monday);
        date.setUTCDate(monday.getUTCDate() + index);
        const active = activityDates.includes(todayKey(date));
        day.querySelector("small").textContent = new Intl.DateTimeFormat("en-US", { weekday: "narrow", timeZone: "UTC" }).format(date);
        day.querySelector("b").textContent = active ? "✓" : "·";
        day.querySelector("b").classList.toggle("day-done", active);
        day.setAttribute("aria-label", `${new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(date)}${active ? ", activity complete" : ", no activity yet"}`);
    });
}

function updateCurriculumProgress() {
    const lessons = window.ChemLearning.getLessons();
    const completed = Array.isArray(learningProgress.completed_lessons)
        ? learningProgress.completed_lessons
        : [];
    const completedCount = lessons.filter((lesson) => completed.includes(lesson.slug)).length;
    document.getElementById("profileUnits").textContent = `${completedCount} of ${lessons.length}`;
    document.getElementById("courseProgressLabel").textContent = `${completedCount} of ${lessons.length} lessons`;
    document.getElementById("courseProgressBar").style.width = `${(completedCount / lessons.length) * 100}%`;

    const lastTopic = lessons.find((lesson) => lesson.slug === learningProgress.current_topic);
    const firstIncomplete = lessons.find((lesson) => !completed.includes(lesson.slug));
    const unlockedIndex = learningProgress.all_lessons_unlocked
        ? -1
        : lessons.findIndex((lesson) => !completedTopics.includes(lesson.topic));
    const maxAvailableIndex = unlockedIndex === -1 ? lessons.length - 1 : unlockedIndex;
    const candidate = lastTopic &&
        !completed.includes(lastTopic.slug) &&
        lessons.indexOf(lastTopic) <= maxAvailableIndex
        ? lastTopic
        : firstIncomplete && lessons.indexOf(firstIncomplete) <= maxAvailableIndex
            ? firstIncomplete
            : lessons[maxAvailableIndex];
    const candidateIndex = lessons.indexOf(candidate);
    const displayTopic = candidate.topic === "IMF" ? "Intermolecular Forces" : candidate.topic;
    document.getElementById("nextUnitLabel").textContent =
        `Recommended next lesson · Topic ${candidateIndex + 1}: ${displayTopic}`;
    const continueTopicIcon = document.getElementById("continueTopicIcon");
    const continueTopicNumber = document.getElementById("continueTopicNumber");
    const continueTopicBadge = document.getElementById("continueTopicBadge");
    if (continueTopicIcon) {
        continueTopicIcon.textContent = candidate.icon || "⚗";
    }
    if (continueTopicNumber) {
        continueTopicNumber.textContent = `Topic ${candidateIndex + 1}`;
    }
    if (continueTopicBadge) {
        continueTopicBadge.textContent = completed.includes(candidate.slug) ? "Review" : "Up next";
    }
    if (homeSpotlightTopic !== candidate.topic) {
        homeSpotlightTopic = candidate.topic;
        homeSpotlightIndex = 0;
    }
    renderHomeSpotlight();
}

function renderHomeSpotlight() {
    const termEl = document.getElementById("spotlightTerm");
    const topicEl = document.getElementById("spotlightTopic");
    const defEl = document.getElementById("spotlightDefinition");
    if (!termEl || !topicEl || !defEl) return;
    const pool = getTopicEntries(homeSpotlightTopic);
    const entries = pool.length ? pool : wordBank.filter((entry) => entry.word && entry.clue);
    if (!entries.length) return;
    const entry = entries[homeSpotlightIndex % entries.length];
    topicEl.textContent = topicNameMap.get(entry.topic)?.title || entry.topic;
    termEl.textContent = entry.title || formatWord(entry.word);
    defEl.textContent = extendedDefinitionsEnabled && entry.extendedDefinition
        ? entry.extendedDefinition
        : getClue(entry);
}

function renderCurriculum() {
    window.ChemLearning.renderCurriculum();
    updateCurriculumProgress();
}

function renderDictionary(searchTerm = "") {
    renderDictionaryByLesson(searchTerm);
}

function openFlashcards(topic) {
    const words = getTopicEntries(topic);
    if (!words.length) {
        showToast(`There are no word bank terms available for ${topic} yet.`);
        return;
    }
    flashcardState = { words: topic === "All units" ? shuffle(words) : words, index: 0, topic };
    document.getElementById("dialogEyebrow").textContent = "UNIT WORD BANK";
    document.getElementById("dialogTitle").textContent = topicNameMap.get(topic)?.title || topic;
    document.getElementById("flashcardPanel").hidden = false;
    document.getElementById("challengePanel").hidden = true;
    document.getElementById("startTopicChallenge").hidden = false;
    document.getElementById("startTopicChallenge").textContent = "Start unit challenge →";
    renderFlashcard();
    lessonDialog.showModal();
    window.ChemAudio.play("openMenu");
}

function renderFlashcard() {
    const entry = flashcardState.words[flashcardState.index];
    const clue = document.getElementById("wordClue");
    document.getElementById("wordTopic").textContent = flashcardState.topic === "All units"
        ? `ALL UNITS · ${entry.topic}`
        : flashcardState.topic;
    document.getElementById("wordTerm").textContent = formatWord(entry.word);
    document.getElementById("wordCounter").textContent = `WORD ${flashcardState.index + 1} OF ${flashcardState.words.length}`;
    clue.textContent = getClue(entry);
    clue.hidden = true;
    document.getElementById("flipWordButton").textContent = "Show definition";
    document.getElementById("previousWordButton").disabled = flashcardState.index === 0;
    document.getElementById("nextWordButton").disabled = flashcardState.index === flashcardState.words.length - 1;
}

function startQuiz(topic, completesUnit = false) {
    window.chemSecureApp.startQuiz(topic).then((result) => {
        quizState = {
            sessionId: result.sessionId,
            questions: result.questions,
            index: 0,
            correct: 0,
            topic,
            completesUnit,
            specialized: false,
            serverPassed: false,
            serverComplete: false
        };
        document.getElementById("dialogEyebrow").textContent = completesUnit ? "UNIT CHALLENGE" : "GAMES LAB · WORD BANK SPRINT";
        document.getElementById("dialogTitle").textContent = topic
            ? `${topicNameMap.get(topic)?.title || topic} challenge`
            : "Word bank sprint";
        const continueButton = document.getElementById("quizContinueButton");
        continueButton.dataset.finished = "false";
        continueButton.innerHTML = 'Continue <span aria-hidden="true">→</span>';
        continueButton.hidden = true;
        document.getElementById("flashcardPanel").hidden = true;
        document.getElementById("challengePanel").hidden = false;
        renderQuestion();
        if (!lessonDialog.open) {
            lessonDialog.showModal();
        }
    }).catch((error) => {
        showToast(error.message);
    });
}

function startSpecializedQuiz() {
    window.chemSecureApp.startSpecializedQuiz().then((result) => {
        quizState = {
            sessionId: result.sessionId,
            questions: result.questions,
            index: 0,
            correct: 0,
            topic: null,
            completesUnit: false,
            specialized: true,
            serverPassed: false,
            serverComplete: false,
            awardedXp: 0
        };
        document.getElementById("dialogEyebrow").textContent = "GAMES LAB · SPECIALIZED QUIZ";
        document.getElementById("dialogTitle").textContent = "Specialized Quiz";
        const continueButton = document.getElementById("quizContinueButton");
        continueButton.dataset.finished = "false";
        continueButton.innerHTML = 'Continue <span aria-hidden="true">→</span>';
        continueButton.hidden = true;
        document.getElementById("flashcardPanel").hidden = true;
        document.getElementById("challengePanel").hidden = false;
        renderQuestion();
        if (!lessonDialog.open) {
            lessonDialog.showModal();
        }
    }).catch((error) => {
        showToast(error.message);
    });
}

function renderQuestion() {
    const question = quizState.questions[quizState.index];
    const answerContainer = document.getElementById("challengeAnswers");
    document.getElementById("quizProgressLabel").textContent =
        `QUESTION ${quizState.index + 1} OF ${quizState.questions.length}`;
    document.getElementById("quizScoreLabel").textContent = `${quizState.correct} correct`;
    const progressTrack = document.getElementById("quizProgressTrack");
    progressTrack.setAttribute("aria-valuemax", String(quizState.questions.length));
    progressTrack.setAttribute("aria-valuenow", String(quizState.index));
    document.getElementById("quizProgressBar").style.width =
        `${(quizState.index / quizState.questions.length) * 100}%`;
    document.getElementById("challengePrompt").textContent = quizState.specialized
        ? question.prompt
        : `Choose the term that matches this clue: ${question.clue}`;
    document.getElementById("quizFeedback").textContent = "";
    document.getElementById("quizContinueButton").hidden = true;
    answerContainer.replaceChildren();
    const options = quizState.specialized ? question.options : question.choices;
    options.forEach((option, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "answer-option";
        button.dataset.answer = quizState.specialized ? String(index) : option;
        const letter = document.createElement("span");
        letter.className = "quiz-option-letter";
        letter.textContent = String.fromCharCode(65 + index);
        const answer = document.createElement("span");
        answer.textContent = quizState.specialized ? option : formatWord(option);
        button.append(letter, answer);
        answerContainer.append(button);
        button.addEventListener("click", () => chooseAnswer(button, question));
    });
}

async function chooseAnswer(button, question) {
    window.ChemAudio.play("selectAnswer");
    const answerContainer = document.getElementById("challengeAnswers");
    answerContainer.querySelectorAll(".answer-option").forEach((option) => {
        option.disabled = true;
    });
    const quizFeedback = document.getElementById("quizFeedback");
    quizFeedback.textContent = "Checking your answer…";
    try {
        const result = quizState.specialized
            ? await window.chemSecureApp.submitSpecializedAnswer(
                quizState.sessionId,
                question.id,
                Number(button.dataset.answer)
            )
            : await window.chemSecureApp.submitAnswer(
                quizState.sessionId,
                question.id,
                button.dataset.answer
            );
        if (result.correct) {
            window.ChemAudio.play("correctAnswer");
            quizState.correct += 1;
            quizFeedback.textContent = result.complete
                ? `Correct! This round earned ${result.awardedXp} XP, including your lesson boost.`
                : "Correct! Finish the round to receive your game reward.";
        } else {
            window.ChemAudio.play("wrongAnswer");
            button.classList.add("incorrect");
            quizFeedback.textContent = quizState.specialized
                ? `Not quite — ${result.correctAnswer}.${result.explanation ? ` ${result.explanation}` : ""}`
                : `Not quite — the answer is ${formatWord(result.correctAnswer)}.`;
        }
        answerContainer.querySelectorAll(".answer-option").forEach((option) => {
            const matchesSpecializedAnswer = quizState.specialized
                && Number(option.dataset.answer) === result.correctAnswerIndex;
            const matchesWordAnswer = !quizState.specialized
                && option.dataset.answer.toLowerCase() === String(result.correctAnswer).toLowerCase();
            if (matchesSpecializedAnswer || matchesWordAnswer) {
                option.classList.add("correct");
            }
        });
        document.getElementById("quizScoreLabel").textContent = `${quizState.correct} correct`;
        const progressTrack = document.getElementById("quizProgressTrack");
        progressTrack.setAttribute("aria-valuenow", String(quizState.index + 1));
        document.getElementById("quizProgressBar").style.width =
            `${((quizState.index + 1) / quizState.questions.length) * 100}%`;
        if (result.complete) {
            updateProgress(result.progress);
        }
        quizState.serverPassed = result.passed;
        quizState.serverComplete = result.complete;
        quizState.awardedXp = result.awardedXp;
    } catch (error) {
        quizFeedback.textContent = `${error.message} Your answer was not confirmed; try submitting it again.`;
        answerContainer.querySelectorAll(".answer-option").forEach((option) => {
            option.disabled = false;
        });
        return;
    }
    document.getElementById("quizContinueButton").hidden = false;
}

function finishQuiz() {
    const passed = quizState.serverPassed;
    const complete = quizState.serverComplete;
    const rewardMessage = quizState.awardedXp > 0
        ? `You earned ${quizState.awardedXp} XP, including your lesson boost.`
        : "This score earned no XP. Rewards depend on performance.";
    document.getElementById("challengePrompt").textContent = complete
        ? `Round complete! You got ${quizState.correct} of ${quizState.questions.length} correct.`
        : "This round was not fully saved. Start another round to continue earning progress.";
    document.getElementById("challengeAnswers").innerHTML = "";
    document.getElementById("quizFeedback").textContent = !complete
        ? "Only answers verified by the server count toward your progress."
        : quizState.completesUnit
        ? `${passed ? "Unit cleared! The next unit is unlocked." : "Score 60% or higher to clear this unit and unlock the next."} ${rewardMessage}`
        : `Play again or study a unit word bank to keep your streak going. ${rewardMessage}`;
    const continueButton = document.getElementById("quizContinueButton");
    continueButton.textContent = "Done";
    continueButton.dataset.finished = "true";
    continueButton.hidden = false;
    quizState.finished = true;
    if (complete && quizState.completesUnit && passed) {
        window.ChemAudio.play("completeLesson");
    }
}

document.getElementById("quizContinueButton").addEventListener("click", () => {
    if (!quizState) {
        lessonDialog.close();
        return;
    }
    if (quizState.finished) {
        quizState = null;
        const button = document.getElementById("quizContinueButton");
        button.dataset.finished = "false";
        button.innerHTML = 'Continue <span aria-hidden="true">→</span>';
        lessonDialog.close();
        return;
    }
    quizState.index += 1;
    if (quizState.index >= quizState.questions.length || quizState.serverComplete) {
        finishQuiz();
    } else {
        renderQuestion();
    }
});

document.getElementById("previousWordButton").addEventListener("click", () => {
    if (flashcardState.index > 0) {
        flashcardState.index -= 1;
        renderFlashcard();
    }
});

document.getElementById("nextWordButton").addEventListener("click", () => {
    if (flashcardState.index < flashcardState.words.length - 1) {
        flashcardState.index += 1;
        renderFlashcard();
    }
});

document.getElementById("flipWordButton").addEventListener("click", () => {
    const clue = document.getElementById("wordClue");
    clue.hidden = !clue.hidden;
    document.getElementById("flipWordButton").textContent = clue.hidden ? "Show definition" : "Hide definition";
});

document.getElementById("startTopicChallenge").addEventListener("click", () => {
    startQuiz(flashcardState.topic, true);
});

document.getElementById("wordSprintButton").addEventListener("click", () => startQuiz(null, false));
document.getElementById("specializedQuizButton").addEventListener("click", startSpecializedQuiz);
document.getElementById("flashcardGameButton").addEventListener("click", () => openFlashcards("All units"));
const toggleAuthPassword = document.getElementById("toggleAuthPassword");
if (toggleAuthPassword) {
    toggleAuthPassword.addEventListener("click", () => {
        const showing = authPasswordInput.type === "text";
        authPasswordInput.type = showing ? "password" : "text";
        toggleAuthPassword.textContent = showing ? "Show" : "Hide";
        toggleAuthPassword.setAttribute("aria-pressed", String(!showing));
        toggleAuthPassword.setAttribute("aria-label", showing ? "Show password" : "Hide password");
        authPasswordInput.focus();
    });
}
document.getElementById("profileButton").addEventListener("click", () => navigateToPage("profile"));
document.getElementById("topProfileButton").addEventListener("click", () => navigateToPage("profile"));
document.getElementById("dictionarySearch").addEventListener("input", (event) => {
    renderDictionary(event.currentTarget.value);
});
document.getElementById("dictionaryPrevLesson").addEventListener("click", () => {
    if (currentDictionaryLessonIndex > 0) {
        currentDictionaryLessonIndex -= 1;
        updateDictionaryNav();
        renderDictionary(document.getElementById("dictionarySearch").value);
    }
});
document.getElementById("dictionaryNextLesson").addEventListener("click", () => {
    if (currentDictionaryLessonIndex < dictionaryLessons.length - 1) {
        currentDictionaryLessonIndex += 1;
        updateDictionaryNav();
        renderDictionary(document.getElementById("dictionarySearch").value);
    }
});
document.getElementById("extendedDefinitionsToggle").addEventListener("change", (event) => {
    extendedDefinitionsEnabled = event.currentTarget.checked;
    saveExtendedDefinitionsPreference(extendedDefinitionsEnabled);
    renderDictionary(document.getElementById("dictionarySearch").value);
    renderHomeSpotlight();
    const feedback = document.getElementById("extendedDefinitionsFeedback");
    feedback.textContent = extendedDefinitionsEnabled
        ? "Extended definitions enabled."
        : "Extended definitions disabled.";
    setTimeout(() => { feedback.textContent = ""; }, 2500);
});
document.getElementById("continueButton").addEventListener("click", () => {
    const lessons = window.ChemLearning.getLessons();
    const current = lessons.find((lesson) => lesson.slug === learningProgress.current_topic);
    const nextIncomplete = lessons.find((lesson) =>
        !(learningProgress.completed_lessons || []).includes(lesson.slug)
    );
    const unlockedIndex = learningProgress.all_lessons_unlocked
        ? -1
        : lessons.findIndex((lesson) => !completedTopics.includes(lesson.topic));
    const lastUnlockedIndex = unlockedIndex === -1 ? lessons.length - 1 : unlockedIndex;
    const topic = current &&
        !(learningProgress.completed_lessons || []).includes(current.slug) &&
        lessons.indexOf(current) <= lastUnlockedIndex
        ? current
        : nextIncomplete && lessons.indexOf(nextIncomplete) <= lastUnlockedIndex
            ? nextIncomplete
            : lessons[lastUnlockedIndex];
    navigateToPage(`lesson/${topic.slug}`);
});

["logoutButton", "mobileLogoutButton", "profileLogoutButton"].forEach((id) => {
    const button = document.getElementById(id);
    if (button) button.addEventListener("click", logOut);
});

const mobileMoreButton = document.getElementById("mobileMoreButton");
const mobileMoreMenu = document.getElementById("mobileMoreMenu");

function closeMobileMoreMenu() {
    mobileMoreMenu.hidden = true;
    mobileMoreButton.setAttribute("aria-expanded", "false");
}

mobileMoreButton.addEventListener("click", () => {
    mobileMoreMenu.hidden = !mobileMoreMenu.hidden;
    mobileMoreButton.setAttribute("aria-expanded", String(!mobileMoreMenu.hidden));
    window.ChemAudio.play(mobileMoreMenu.hidden ? "closeMenu" : "openMenu");
});

lessonDialog.addEventListener("close", () => {
    window.ChemAudio.play("closeMenu");
    if (quizState && quizState.finished) {
        quizState = null;
    }
});

document.addEventListener("click", (event) => {
    if (!mobileMoreMenu.contains(event.target) && !mobileMoreButton.contains(event.target)) {
        closeMobileMoreMenu();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        closeMobileMoreMenu();
    }
});

async function logOut() {
    const buttons = [
        document.getElementById("logoutButton"),
        document.getElementById("mobileLogoutButton"),
        document.getElementById("profileLogoutButton")
    ].filter((button) => button !== null);
    closeMobileMoreMenu();
    buttons.forEach((button) => {
        button.disabled = true;
    });
    try {
        await window.chemSecureApp.signOut();
        showSignedOut();
    } catch (error) {
        showToast(error.message);
    } finally {
        buttons.forEach((button) => {
            button.disabled = false;
        });
    }
}

document.getElementById("passwordChangeForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = document.getElementById("changePasswordButton");
    const feedback = document.getElementById("passwordChangeFeedback");
    const password = document.getElementById("newPassword").value;
    button.disabled = true;
    feedback.textContent = "";
    try {
        await window.chemSecureApp.updatePassword(password);
        form.reset();
        feedback.textContent = "Password updated. Keep it private and do not reuse your school account password.";
    } catch (error) {
        feedback.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

document.getElementById("displayNameForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) {
        return;
    }
    const button = document.getElementById("changeDisplayNameButton");
    const feedback = document.getElementById("displayNameFeedback");
    const displayName = document.getElementById("profileDisplayName").value.trim();
    button.disabled = true;
    feedback.textContent = "";
    try {
        const updatedProfile = await window.chemSecureApp.updateDisplayName(displayName);
        currentProfile.display_name = updatedProfile.display_name;
        updateName(updatedProfile.display_name);
        document.getElementById("profileDisplayName").value = updatedProfile.display_name;
        feedback.textContent = "Display name updated.";
    } catch (error) {
        feedback.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

function setAvatarControlsDisabled(disabled) {
    document.querySelectorAll(".avatar-choice, #profileAvatarUpload, #resetProfileAvatarButton")
        .forEach((control) => { control.disabled = disabled; });
}

document.querySelectorAll(".avatar-choice").forEach((button) => {
    button.addEventListener("click", async () => {
        const feedback = document.getElementById("avatarFeedback");
        const path = avatarPathByPreset.get(button.dataset.avatarSrc);
        if (!path) {
            feedback.textContent = "That profile picture is not available.";
            return;
        }
        setAvatarControlsDisabled(true);
        feedback.textContent = "Updating profile picture…";
        try {
            const result = await window.chemSecureApp.setProfileAvatar(path);
            currentProfile.avatar_path = result.avatar_path;
            updateAvatarImages(button.dataset.avatarSrc);
            feedback.textContent = result.cleanupError
                ? `Profile picture updated, but the previous upload could not be removed: ${result.cleanupError}`
                : "Profile picture updated and shared with classmates.";
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            setAvatarControlsDisabled(false);
        }
    });
});

document.getElementById("profileAvatarUpload").addEventListener("change", async (event) => {
    const input = event.currentTarget;
    const file = input.files[0];
    const feedback = document.getElementById("avatarFeedback");
    if (!file) {
        return;
    }
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
        feedback.textContent = "Choose a PNG, JPEG, WebP, or GIF image.";
        input.value = "";
        return;
    }
    if (file.size > 5 * 1024 * 1024) {
        feedback.textContent = "Choose an image smaller than 5 MB.";
        input.value = "";
        return;
    }
    feedback.textContent = "Updating profile picture…";
    setAvatarControlsDisabled(true);
    try {
        const imageBlob = await createAvatarImage(file);
        const result = await window.chemSecureApp.uploadProfileAvatar(imageBlob);
        currentProfile.avatar_path = result.avatar_path;
        if (result.avatar_url) {
            updateAvatarImages(result.avatar_url);
            feedback.textContent = result.cleanupError
                ? `Picture shared, but the previous upload could not be removed: ${result.cleanupError}`
                : "Picture uploaded and shared with classmates.";
        } else {
            updateAvatarImages(defaultAvatar);
            feedback.textContent = result.previewError || "Picture saved, but its preview could not be loaded.";
        }
    } catch (error) {
        feedback.textContent = error.message;
    } finally {
        input.value = "";
        setAvatarControlsDisabled(false);
    }
});

document.getElementById("resetProfileAvatarButton").addEventListener("click", async () => {
    const feedback = document.getElementById("avatarFeedback");
    setAvatarControlsDisabled(true);
    feedback.textContent = "Resetting profile picture…";
    try {
        const result = await window.chemSecureApp.setProfileAvatar(null);
        currentProfile.avatar_path = result.avatar_path;
        updateAvatarImages(defaultAvatar);
        let notices = [];
        if (result.cleanupError) {
            notices.push(`The previous upload could not be removed: ${result.cleanupError}`);
        }
        try {
            window.localStorage.removeItem(getAvatarStorageKey());
        } catch (error) {
            notices.push(`The old local copy could not be removed: ${error.message}`);
        }
        feedback.textContent = notices.length
            ? `Profile picture reset. ${notices.join(" ")}`
            : "Profile picture reset.";
    } catch (error) {
        feedback.textContent = `Could not reset the profile picture: ${error.message}`;
    } finally {
        setAvatarControlsDisabled(false);
    }
});

const soundEffectsToggle = document.getElementById("soundEffectsToggle");
const adminSettingsFeedback = document.getElementById("adminSettingsFeedback");
soundEffectsToggle.checked = window.ChemAudio.isEnabled();
soundEffectsToggle.addEventListener("change", () => {
    try {
        window.ChemAudio.setEnabled(soundEffectsToggle.checked);
        adminSettingsFeedback.textContent = soundEffectsToggle.checked
            ? "Sound effects enabled on this device."
            : "Sound effects disabled on this device.";
    } catch (error) {
        soundEffectsToggle.checked = window.ChemAudio.isEnabled();
        adminSettingsFeedback.textContent = error.message;
    }
});

function showAppPage(pageName) {
    const lessonRoute = /^lesson\/([a-z0-9-]+)(?:\/([0-4]))?$/.exec(pageName);
    const lessonSlug = lessonRoute?.[1] || null;
    const lessonStage = lessonRoute?.[2] === undefined ? undefined : Number(lessonRoute[2]);
    const validPages = ["home", "lessons", "games", "leaderboard", "dictionary", "profile", "notice-board", "lesson"];
    if (pageName === "admin" && currentProfile?.role === "admin") {
        validPages.push("admin");
    }
    const selectedPage = lessonSlug
        ? "lesson"
        : validPages.includes(pageName) ? pageName : "home";
    document.querySelectorAll(".app-page").forEach((page) => {
        page.hidden = page.id !== `page-${selectedPage}`;
    });
    const navPage = selectedPage === "lesson" ? "lessons" : selectedPage;
    document.querySelectorAll(".nav-link").forEach((link) => {
        const isCurrent = link.dataset.page === navPage;
        link.classList.toggle("active", isCurrent);
        if (isCurrent) {
            link.setAttribute("aria-current", "page");
        } else {
            link.removeAttribute("aria-current");
        }
    });
    window.scrollTo(0, 0);
    if (selectedPage === "leaderboard") {
        loadLeaderboard();
    }
    if (selectedPage === "admin" && currentProfile?.role === "admin") {
        loadAdminRoster();
        if (adminRosterRefreshTimer === null) {
            adminRosterRefreshTimer = window.setInterval(() => {
                if (currentProfile?.role === "admin" &&
                    !document.getElementById("page-admin").hidden &&
                    document.visibilityState === "visible") {
                    loadAdminRoster(false);
                }
            }, 30000);
        }
    } else if (adminRosterRefreshTimer !== null) {
        window.clearInterval(adminRosterRefreshTimer);
        adminRosterRefreshTimer = null;
    }
    if (selectedPage === "notice-board" && currentProfile) {
        loadNoticeBoard();
    }
    if (selectedPage === "profile") {
        updateScreenTimeDisplay();
    }
    if (selectedPage === "lesson" && lessonSlug) {
        window.ChemLearning.openTopic(lessonSlug, lessonStage);
    }
    if (selectedPage === "dictionary") {
        dictionaryLessons = getDictionaryLessons();
        currentDictionaryLessonIndex = 0;
        const dictionarySearch = document.getElementById("dictionarySearch");
        if (dictionarySearch) {
            dictionarySearch.value = "";
        }
        updateDictionaryNav();
        renderDictionary();
    }
}

function navigateToPage(pageName) {
    const destination = `#${pageName}`;
    if (window.location.hash === destination) {
        return;
    }
    window.history.pushState(null, "", destination);
    showAppPage(pageName);
}

document.querySelectorAll(".nav-link[href^='#'], .mobile-menu-link[href^='#'], .brand[href='#home']").forEach((link) => {
    link.addEventListener("click", (event) => {
        event.preventDefault();
        if (link.closest("#mobileMoreMenu")) {
            closeMobileMoreMenu();
        }
        navigateToPage(link.dataset.page || link.getAttribute("href").slice(1));
    });
});

function showCurrentRoute() {
    closeMobileMoreMenu();
    showAppPage(window.location.hash.slice(1));
}

window.addEventListener("popstate", showCurrentRoute);

window.addEventListener("pageshow", (event) => {
    if (!event.persisted || !currentProfile) {
        return;
    }
    window.chemSecureApp.refreshProgress()
        .then((progress) => {
            if (progress) {
                updateProgress(progress);
            }
        })
        .catch((error) => {
            showToast(error.message);
        });
});

function createCrownIcon(place) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 36 26");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", `podium-crown podium-crown-${place}`);

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M4 20 L2 7 L10 13 L18 3 L26 13 L34 7 L32 20 Z M4 22 H32 V25 H4 Z");
    svg.append(path);
    return svg;
}

function createLeaderboardAvatar(student, className) {
    const avatar = document.createElement("img");
    avatar.className = className;
    avatar.src = avatarPresetPaths.get(student.avatar_path) || student.avatar_url || defaultAvatar;
    avatar.loading = "lazy";
    avatar.alt = "";
    avatar.onerror = () => {
        avatar.onerror = null;
        avatar.src = defaultAvatar;
    };
    return avatar;
}

async function loadLeaderboard() {
    const empty = document.querySelector(".class-leaderboard-empty");
    const podium = document.getElementById("leaderboardPodium");
    const list = document.getElementById("leaderboardList");
    if (empty) {
        empty.hidden = true;
    }
    if (podium) {
        podium.hidden = true;
    }
    if (list) {
        list.hidden = false;
        list.textContent = "Loading class rankings…";
    }
    try {
        await window.chemSecureApp.subscribeLeaderboard(
            renderLeaderboard,
            (message) => {
                if (podium) {
                    podium.replaceChildren();
                    podium.hidden = true;
                }
                if (list) {
                    list.hidden = false;
                    list.textContent = message;
                }
            }
        );
    } catch (error) {
        if (podium) {
            podium.replaceChildren();
            podium.hidden = true;
        }
        if (list) {
            list.hidden = false;
            list.textContent = error.message;
        }
    }
}

function renderLeaderboard(students) {
    const podium = document.getElementById("leaderboardPodium");
    const list = document.getElementById("leaderboardList");
    const empty = document.querySelector(".class-leaderboard-empty");
    if (!list || !podium || !currentProfile) {
        return;
    }
    const avatarStatus = document.getElementById("leaderboardAvatarStatus");
    const avatarLoadFailed = students.some((student) => student.avatar_load_failed);
    avatarStatus.hidden = !avatarLoadFailed;
    avatarStatus.textContent = avatarLoadFailed
        ? "Some shared profile pictures could not be loaded. Refresh the page to try again."
        : "";
    podium.replaceChildren();
    list.replaceChildren();

    if (!students.length) {
        podium.hidden = true;
        list.hidden = true;
        if (empty) {
            empty.hidden = false;
            const title = empty.querySelector("strong");
            const body = empty.querySelector("p");
            const note = empty.querySelector("small");
            if (title) title.textContent = "No active rankings yet";
            if (body) body.textContent = "Complete lessons or verified games to put the first chemist on the podium.";
            if (note) note.textContent = "Class scores update automatically.";
        }
        return;
    }

    if (empty) {
        empty.hidden = true;
    }

    const topThree = students.slice(0, 3);
    const displayOrder = topThree.length === 3
        ? [1, 0, 2]
        : topThree.length === 2
            ? [1, 0]
            : [0];
    podium.dataset.count = String(topThree.length);
    podium.hidden = false;

    displayOrder.forEach((rankIndex) => {
        const student = topThree[rankIndex];
        const place = rankIndex + 1;
        const isCurrentUser = student.user_id && student.user_id === currentProfile.id;

        const slot = document.createElement("div");
        slot.className = `podium-slot podium-place-${place}${isCurrentUser ? " is-you" : ""}`;

        const contender = document.createElement("div");
        contender.className = "podium-contender";

        const crown = createCrownIcon(place);
        const avatarWrap = document.createElement("div");
        avatarWrap.className = "podium-avatar-wrap";
        avatarWrap.append(createLeaderboardAvatar(student, "podium-avatar"));

        const nameRow = document.createElement("div");
        nameRow.className = "podium-name-row";
        const name = document.createElement("strong");
        name.className = "podium-name";
        name.textContent = student.display_name;
        nameRow.append(name);
        if (isCurrentUser) {
            const youTag = document.createElement("span");
            youTag.className = "leaderboard-you-badge";
            youTag.textContent = "You";
            nameRow.append(youTag);
        }

        const xp = document.createElement("span");
        xp.className = "podium-xp";
        xp.textContent = `${Number(student.total_xp || 0).toLocaleString("en-US")} XP`;

        contender.append(crown, avatarWrap, nameRow, xp);

        const pedestal = document.createElement("div");
        pedestal.className = "podium-pedestal";
        const medal = document.createElement("span");
        medal.className = "podium-rank-badge";
        medal.textContent = String(place);
        const label = document.createElement("small");
        label.className = "podium-rank-label";
        label.textContent = place === 1 ? "1st place" : place === 2 ? "2nd place" : "3rd place";
        pedestal.append(medal, label);

        slot.append(contender, pedestal);
        podium.append(slot);
    });

    const rest = students.slice(3);
    if (!rest.length) {
        list.hidden = true;
        return;
    }

    list.hidden = false;
    list.setAttribute("start", "4");
    rest.forEach((student, offset) => {
        const place = offset + 4;
        const isCurrentUser = student.user_id && student.user_id === currentProfile.id;
        const row = document.createElement("li");
        row.className = `leaderboard-row${isCurrentUser ? " is-you" : ""}`;
        const rank = document.createElement("span");
        rank.className = "leaderboard-rank";
        rank.textContent = `#${place}`;
        const player = document.createElement("span");
        player.className = "leaderboard-player";
        const avatar = createLeaderboardAvatar(student, "leaderboard-avatar");
        const name = document.createElement("strong");
        name.textContent = student.display_name;
        player.append(avatar, name);
        if (isCurrentUser) {
            const youTag = document.createElement("span");
            youTag.className = "leaderboard-you-badge";
            youTag.textContent = "You";
            player.append(youTag);
        }
        const xp = document.createElement("span");
        xp.className = "leaderboard-xp-value";
        xp.textContent = `${Number(student.total_xp || 0).toLocaleString("en-US")} XP`;
        row.append(rank, player, xp);
        list.append(row);
    });
}

function formatNoticeDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return "Date unavailable";
    }
    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(date);
}

function renderNoticeBoard(notices) {
    noticeBoardItems = notices;
    const list = document.getElementById("noticesList");
    list.replaceChildren();
    if (!notices.length) {
        const empty = document.createElement("p");
        empty.className = "notice-empty-state";
        empty.textContent = currentProfile?.role === "admin"
            ? "No notices yet. Post an update for your class."
            : "There are no current notices.";
        list.append(empty);
        return;
    }

    notices.forEach((notice) => {
        const card = document.createElement("article");
        card.className = "notice-card";

        const heading = document.createElement("div");
        heading.className = "notice-card-heading";
        const title = document.createElement("h2");
        title.textContent = notice.title;
        heading.append(title);

        const expired = notice.expires_at && new Date(notice.expires_at).getTime() <= Date.now();
        if (notice.is_active === false || expired) {
            const status = document.createElement("span");
            status.className = "notice-card-status";
            status.textContent = expired ? "Expired" : "Unpublished";
            heading.append(status);
        }

        const metadata = document.createElement("div");
        metadata.className = "notice-card-meta";
        const audience = document.createElement("span");
        audience.textContent = `Audience: ${
            notice.audience === "students" ? "students" :
            notice.audience === "admins" ? "admins" : "everyone"
        }`;
        const posted = document.createElement("span");
        posted.textContent = `Posted ${formatNoticeDate(notice.created_at)}`;
        metadata.append(audience, posted);
        if (notice.createdByName) {
            const author = document.createElement("span");
            author.textContent = `By ${notice.createdByName}`;
            metadata.append(author);
        }

        const content = document.createElement("p");
        content.className = "notice-card-content";
        content.textContent = notice.content;
        card.append(heading, metadata, content);

        if (currentProfile?.role === "admin") {
            const actions = document.createElement("div");
            actions.className = "notice-card-actions";
            const editButton = document.createElement("button");
            editButton.type = "button";
            editButton.className = "secondary-button";
            editButton.dataset.noticeAction = "edit";
            editButton.dataset.noticeId = notice.id;
            editButton.textContent = "Edit";
            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "secondary-button";
            deleteButton.dataset.noticeAction = "delete";
            deleteButton.dataset.noticeId = notice.id;
            deleteButton.textContent = "Delete";
            actions.append(editButton, deleteButton);
            card.append(actions);
        }
        list.append(card);
    });
}

function resetNoticeForm() {
    const form = document.getElementById("noticeForm");
    if (!form) return;
    form.reset();
    document.getElementById("noticeId").value = "";
    document.getElementById("noticeFormHeading").textContent = "Post an update";
    document.getElementById("saveNoticeButton").textContent = "Publish notice";
    document.getElementById("cancelNoticeEditButton").hidden = true;
}

function editNotice(notice) {
    const form = document.getElementById("noticeForm");
    document.getElementById("noticeId").value = notice.id;
    document.getElementById("noticeTitle").value = notice.title;
    document.getElementById("noticeContent").value = notice.content;
    document.getElementById("noticeAudience").value = notice.audience;
    document.getElementById("noticeIsActive").checked = notice.is_active;
    if (notice.expires_at) {
        const date = new Date(notice.expires_at);
        document.getElementById("noticeExpiresAt").value = Number.isNaN(date.getTime())
            ? ""
            : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    } else {
        document.getElementById("noticeExpiresAt").value = "";
    }
    document.getElementById("noticeFormHeading").textContent = "Edit notice";
    document.getElementById("saveNoticeButton").textContent = "Save changes";
    document.getElementById("cancelNoticeEditButton").hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("noticeTitle").focus();
}

async function loadNoticeBoard() {
    const profile = currentProfile;
    if (!profile) return false;
    const feedback = document.getElementById("noticeBoardFeedback");
    feedback.textContent = "Loading notices…";
    try {
        const result = profile.role === "admin"
            ? { notices: await window.chemSecureApp.adminListNotices() }
            : { notices: await window.chemSecureApp.getVisibleNotices() };
        if (currentProfile?.id !== profile.id) return false;
        if (!Array.isArray(result.notices)) {
            throw new Error("The notice board returned an invalid response.");
        }
        renderNoticeBoard(result.notices);
        feedback.textContent = "";
        return true;
    } catch (error) {
        if (currentProfile?.id === profile.id) {
            feedback.textContent = error.message;
        }
        return false;
    }
}

async function loadAdminRoster(showLoading = true) {
    if (adminRosterLoading) {
        return false;
    }
    adminRosterLoading = true;
    const feedback = document.getElementById("adminFeedback");
    if (showLoading) {
        feedback.textContent = "Loading student accounts…";
    }
    try {
        const result = await window.chemSecureApp.adminRequest({ action: "list_students" });
        if (currentProfile?.role !== "admin") {
            return;
        }
        renderAdminRoster(result.students);
        feedback.textContent = "";
        return true;
    } catch (error) {
        feedback.textContent = error.message;
        return false;
    } finally {
        adminRosterLoading = false;
    }
}

function formatAdminTimestamp(timestamp) {
    if (!timestamp) {
        return "";
    }
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) {
        return "Unavailable";
    }
    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(date);
}

function renderAdminRoster(students) {
    if (currentProfile?.role !== "admin") {
        return;
    }
    adminStudents = students;
    const body = document.getElementById("adminRosterBody");
    body.replaceChildren();
    students.forEach((student) => {
        const row = document.createElement("tr");
        const identity = document.createElement("td");
        const name = document.createElement("strong");
        name.textContent = student.display_name;
        const id = document.createElement("small");
        id.textContent = student.student_id;
        identity.append(name, id);

        const accountStatus = document.createElement("td");
        accountStatus.textContent = student.is_active ? "Enabled" : "Disabled";
        const presence = document.createElement("td");
        presence.className = "admin-presence";
        const lastSeenTime = student.last_seen_at ? Date.parse(student.last_seen_at) : NaN;
        const secondsSinceSeen = (Date.now() - lastSeenTime) / 1000;
        const isOnline = Number.isFinite(lastSeenTime) &&
            secondsSinceSeen >= 0 && secondsSinceSeen <= 120 && student.is_active;
        const hasSignedIn = Boolean(student.last_sign_in_at);
        const presenceState = isOnline ? "online" : hasSignedIn ? "offline" : "never";
        const indicator = document.createElement("span");
        indicator.className = `admin-presence-indicator admin-presence-${presenceState}`;
        indicator.setAttribute("aria-hidden", "true");
        const presenceLabel = document.createElement("strong");
        presenceLabel.textContent = isOnline
            ? "Active now"
            : hasSignedIn ? "Logged in before" : "Never logged in";
        const signInTime = document.createElement("small");
        signInTime.textContent = hasSignedIn
            ? `Last sign-in: ${formatAdminTimestamp(student.last_sign_in_at)}`
            : "No successful sign-in yet";
        presence.append(indicator, presenceLabel, signInTime);
        if (student.last_seen_at) {
            const lastSeen = document.createElement("small");
            lastSeen.textContent = `Last active: ${formatAdminTimestamp(student.last_seen_at)}`;
            presence.append(lastSeen);
        }
        const xp = document.createElement("td");
        xp.textContent = `${student.progress.total_xp} XP`;
        const screenTime = document.createElement("td");
        screenTime.className = "admin-screen-time";
        screenTime.dataset.userId = student.id;
        screenTime.textContent = formatScreenTime(student.total_seconds);
        const progress = document.createElement("td");
        const units = student.progress.completed_topics.length;
        const activeDays = student.progress.activity_dates.length;
        progress.textContent = `${units} units · ${activeDays} active days`;
        const actions = document.createElement("td");
        const rename = document.createElement("button");
        rename.className = "secondary-button roster-action";
        rename.type = "button";
        rename.textContent = "Change name";
        rename.dataset.action = "rename_student";
        rename.dataset.userId = student.id;
        const toggle = document.createElement("button");
        toggle.className = "secondary-button roster-action";
        toggle.type = "button";
        toggle.textContent = student.is_active ? "Deactivate" : "Activate";
        toggle.dataset.action = "set_active";
        toggle.dataset.userId = student.id;
        toggle.dataset.active = String(!student.is_active);
        const reset = document.createElement("button");
        reset.className = "secondary-button roster-action";
        reset.type = "button";
        reset.textContent = "Reset password";
        reset.dataset.action = "reset_password";
        reset.dataset.userId = student.id;
        const viewProgress = document.createElement("button");
        viewProgress.className = "secondary-button roster-action";
        viewProgress.type = "button";
        viewProgress.textContent = "View progress";
        viewProgress.dataset.action = "view_progress";
        viewProgress.dataset.userId = student.id;
        const unlockLessons = document.createElement("button");
        unlockLessons.className = "secondary-button roster-action";
        unlockLessons.type = "button";
        unlockLessons.textContent = student.progress.all_lessons_unlocked
            ? "All lessons unlocked"
            : "Unlock all lessons";
        unlockLessons.disabled = student.progress.all_lessons_unlocked;
        unlockLessons.dataset.action = "unlock_all_lessons";
        unlockLessons.dataset.userId = student.id;
        const adjustXp = document.createElement("button");
        adjustXp.className = "secondary-button roster-action";
        adjustXp.type = "button";
        adjustXp.textContent = "Adjust XP";
        adjustXp.dataset.action = "adjust_xp";
        adjustXp.dataset.userId = student.id;
        const resetScreenTime = document.createElement("button");
        resetScreenTime.className = "secondary-button roster-action";
        resetScreenTime.type = "button";
        resetScreenTime.textContent = "Reset screen time";
        resetScreenTime.dataset.action = "reset_screen_time";
        resetScreenTime.dataset.userId = student.id;
        actions.append(rename, toggle, reset, adjustXp, viewProgress, unlockLessons, resetScreenTime);
        row.append(identity, accountStatus, presence, xp, screenTime, progress, actions);
        body.append(row);
    });
}

const noticeForm = document.getElementById("noticeForm");
if (noticeForm) noticeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const feedback = document.getElementById("noticeBoardFeedback");
    const submit = document.getElementById("saveNoticeButton");
    const noticeId = document.getElementById("noticeId").value;
    const expiresValue = document.getElementById("noticeExpiresAt").value;
    let expiresAt = null;
    if (expiresValue) {
        const expiry = new Date(expiresValue);
        if (Number.isNaN(expiry.getTime())) {
            feedback.textContent = "Choose a valid notice expiry date.";
            return;
        }
        expiresAt = expiry.toISOString();
    }

    submit.disabled = true;
    feedback.textContent = noticeId ? "Saving notice changes…" : "Publishing notice…";
    try {
        await window.chemSecureApp.adminSaveNotice(noticeId || null, {
            title: document.getElementById("noticeTitle").value,
            content: document.getElementById("noticeContent").value,
            audience: document.getElementById("noticeAudience").value,
            isActive: document.getElementById("noticeIsActive").checked,
            expiresAt
        });
        resetNoticeForm();
        const refreshed = await loadNoticeBoard();
        feedback.textContent = refreshed
            ? noticeId ? "Notice updated." : "Notice published."
            : "The notice was saved, but the board could not be refreshed. Reload the page.";
    } catch (error) {
        feedback.textContent = error.message;
    } finally {
        submit.disabled = false;
    }
});

const cancelNoticeEditButton = document.getElementById("cancelNoticeEditButton");
if (cancelNoticeEditButton) cancelNoticeEditButton.addEventListener("click", () => {
    resetNoticeForm();
    document.getElementById("noticeBoardFeedback").textContent = "";
});

const noticesListElement = document.getElementById("noticesList");
if (noticesListElement) noticesListElement.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-notice-action]");
    if (!button) return;
    const notice = noticeBoardItems.find((item) => item.id === button.dataset.noticeId);
    if (!notice || currentProfile?.role !== "admin") {
        return;
    }
    if (button.dataset.noticeAction === "edit") {
        editNotice(notice);
        return;
    }
    if (button.dataset.noticeAction !== "delete" ||
        !window.confirm(`Delete "${notice.title}"? This cannot be undone.`)) {
        return;
    }

    const feedback = document.getElementById("noticeBoardFeedback");
    button.disabled = true;
    feedback.textContent = "Deleting notice…";
    try {
        await window.chemSecureApp.adminDeleteNotice(notice.id);
        const refreshed = await loadNoticeBoard();
        feedback.textContent = refreshed
            ? "Notice deleted."
            : "The notice was deleted, but the board could not be refreshed. Reload the page.";
        if (document.getElementById("noticeId").value === notice.id) {
            resetNoticeForm();
        }
    } catch (error) {
        feedback.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

document.getElementById("adminCreateForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = document.getElementById("createStudentButton");
    const feedback = document.getElementById("adminFeedback");
    const studentId = document.getElementById("newStudentId").value;
    const displayName = document.getElementById("newDisplayName").value;
    const temporaryPassword = document.getElementById("newTemporaryPassword").value;
    submit.disabled = true;
    feedback.textContent = "Creating student account…";
    try {
        await window.chemSecureApp.adminRequest({
            action: "create_student", studentId, displayName, temporaryPassword
        });
        form.reset();
        feedback.textContent = "Student account created. Share the temporary password with the student privately.";
        await loadAdminRoster();
    } catch (error) {
        feedback.textContent = error.message;
    } finally {
        submit.disabled = false;
    }
});

document.getElementById("adminRosterBody").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) {
        return;
    }
    const feedback = document.getElementById("adminFeedback");
    let successMessage = "";
    button.disabled = true;
    try {
        if (button.dataset.action === "rename_student") {
            const student = adminStudents.find((item) => item.id === button.dataset.userId);
            if (!student) {
                throw new Error("The selected student account is no longer available.");
            }
            const displayName = window.prompt("Enter a display name (1–60 characters).", student.display_name);
            if (displayName === null) {
                return;
            }
            await window.chemSecureApp.adminRequest({
                action: "rename_student",
                userId: button.dataset.userId,
                displayName
            });
            successMessage = "Student display name updated.";
        } else if (button.dataset.action === "set_active") {
            await window.chemSecureApp.adminRequest({
                action: "set_active",
                userId: button.dataset.userId,
                isActive: button.dataset.active === "true"
            });
        } else if (button.dataset.action === "unlock_all_lessons") {
            await window.chemSecureApp.adminRequest({
                action: "unlock_all_lessons",
                userId: button.dataset.userId
            });
            successMessage = "All lessons unlocked. Completed lessons and the XP multiplier remain unchanged.";
        } else if (button.dataset.action === "adjust_xp") {
            const student = adminStudents.find((item) => item.id === button.dataset.userId);
            if (!student) {
                throw new Error("The selected student account is no longer available.");
            }
            const currentXp = Number(student.progress?.total_xp) || 0;
            const input = window.prompt(
                `Adjust XP for ${student.display_name} (Current: ${currentXp} XP).\nEnter amount to reward (+) or deduct (-), e.g. +50 or -25:`
            );
            if (input === null) {
                return;
            }
            const amount = parseInt(input.trim().replace(/^\+/, ""), 10);
            if (isNaN(amount) || amount === 0) {
                throw new Error("Please enter a valid non-zero number to adjust XP.");
            }
            const result = await window.chemSecureApp.adminRequest({
                action: "adjust_xp",
                userId: button.dataset.userId,
                amount
            });
            const nextTotal = result?.total_xp !== undefined ? result.total_xp : Math.max(0, currentXp + amount);
            successMessage = `${amount > 0 ? "Rewarded" : "Deducted"} ${Math.abs(amount)} XP for ${student.display_name}. New total: ${nextTotal} XP.`;
        } else if (button.dataset.action === "reset_screen_time") {
            const student = adminStudents.find((item) => item.id === button.dataset.userId);
            if (!student) {
                throw new Error("The selected student account is no longer available.");
            }
            if (!window.confirm(`Reset screen time for ${student.display_name}?`)) {
                return;
            }
            await window.chemSecureApp.adminResetScreenTime(button.dataset.userId);
            successMessage = `Screen time reset for ${student.display_name}.`;
        } else {
            if (button.dataset.action === "reset_password") {
                const temporaryPassword = window.prompt("Enter a new temporary password (6–128 characters).");
                if (!temporaryPassword) {
                    return;
                }
                await window.chemSecureApp.adminRequest({
                    action: "reset_password",
                    userId: button.dataset.userId,
                    temporaryPassword
                });
                successMessage = "Password reset. Share the new temporary password with the student privately.";
            } else {
                const student = adminStudents.find((item) => item.id === button.dataset.userId);
                if (student) {
                    const units = student.progress.completed_topics.length
                        ? student.progress.completed_topics.join(", ")
                        : "none completed";
                    const dates = student.progress.activity_dates.length
                        ? student.progress.activity_dates.join(", ")
                        : "no recorded activity";
                    const dailyXp = student.progress.daily_date === todayKey()
                        ? student.progress.daily_xp
                        : 0;
                    feedback.textContent = `${student.display_name}: ${student.progress.total_xp} total XP, ${dailyXp} XP today, units: ${units}; activity dates: ${dates}.`;
                }
            }
        }
        if (button.dataset.action !== "view_progress") {
            const rosterLoaded = await loadAdminRoster();
            if (rosterLoaded && successMessage) {
                feedback.textContent = successMessage;
            }
        }
    } catch (error) {
        feedback.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

document.getElementById("syncQuestionBankButton").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const feedback = document.getElementById("adminFeedback");
    button.disabled = true;
    feedback.textContent = "Saving the chemistry question bank…";
    try {
        const questionsByKey = new Map();
        wordBank.forEach((entry) => {
            const clue = getClue(entry);
            if (entry.word && clue) {
                const key = `${entry.topic}:${entry.word.toLocaleLowerCase()}`;
                if (!questionsByKey.has(key)) {
                    questionsByKey.set(key, { topic: entry.topic, word: entry.word, clue });
                }
            }
        });
        const result = await window.chemSecureApp.adminRequest({
            action: "sync_questions",
            questions: [...questionsByKey.values()]
        });
        feedback.textContent = `${result.imported} chemistry questions are ready for games.`;
    } catch (error) {
        feedback.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

async function handleAuthenticated(profile, progress) {
    currentProfile = profile;
    authScreen.hidden = true;
    appShell.hidden = false;
    document.getElementById("adminNavLink").hidden = profile.role !== "admin";
    document.getElementById("mobileAdminMenuLink").hidden = profile.role !== "admin";
    const mobileNoticeBoardMenuLink = document.getElementById("mobileNoticeBoardMenuLink");
    if (mobileNoticeBoardMenuLink) mobileNoticeBoardMenuLink.hidden = false;
    const noticeBoardNavLink = document.getElementById("noticeBoardNavLink");
    if (noticeBoardNavLink) noticeBoardNavLink.hidden = false;
    const noticeAdminTools = document.getElementById("noticeAdminTools");
    if (noticeAdminTools) noticeAdminTools.hidden = profile.role !== "admin";
    const roleBadge = document.getElementById("profileRoleBadge");
    if (roleBadge) {
        roleBadge.textContent = profile.role === "admin" ? "Researcher / Admin" : "Student";
        roleBadge.hidden = false;
    }
    document.getElementById("profileDisplayName").value = profile.display_name;
    document.getElementById("avatarFeedback").textContent = "";
    loadProfileAvatar();
    extendedDefinitionsEnabled = loadExtendedDefinitionsPreference();
    const extendedDefinitionsToggle = document.getElementById("extendedDefinitionsToggle");
    if (extendedDefinitionsToggle) {
        extendedDefinitionsToggle.checked = extendedDefinitionsEnabled;
    }
    updateName(profile.display_name);
    updateProgress(progress);
    try {
        const screenTime = await window.chemSecureApp.getScreenTime();
        const serverSeconds = screenTime?.total_seconds || 0;
        const localSeconds = parseInt(window.localStorage.getItem(getScreenTimeStorageKey(profile.id)) || "0", 10);
        screenTimeTotal = Math.max(serverSeconds, localSeconds);
        updateScreenTimeDisplay();
    } catch (error) {
        const localSeconds = parseInt(window.localStorage.getItem(getScreenTimeStorageKey(profile.id)) || "0", 10);
        screenTimeTotal = localSeconds;
        updateScreenTimeDisplay();
        console.warn("Could not load screen time.", error);
    }
    if (screenTimeTracker) {
        screenTimeTracker.stop();
    }
    screenTimeTracker = new ScreenTimeTracker(profile.id);
    showAppPage(window.location.hash.slice(1));
}

document.getElementById("todayDate").textContent = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric"
}).format(new Date());
window.ChemLearning.configure({
    request: (action, payload) => window.chemSecureApp.updateLearning(action, payload),
    onProgress: updateProgress,
    onToast: showToast,
    navigate: navigateToPage,
    openWords: openFlashcards,
    onLessonComplete: () => window.ChemAudio.play("completeLesson")
});
renderDictionary();
showSignedOut();
window.chemSecureApp.start(
    handleAuthenticated,
    showSignedOut,
    (message) => {
        authFeedback.textContent = message;
        showSignedOut();
    }
);
