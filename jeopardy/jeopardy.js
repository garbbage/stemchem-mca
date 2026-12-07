(function () {
    "use strict";

    const categories = [
        "Atomic Structure", "Periodic Table", "Chemical Bonding", "Chemical Reactions", "Acids and Bases"
    ];
    const points = [200, 400, 600, 800, 1000];
    const preferenceKey = "stemchem-jeopardy-audio";
    const state = { score: 0, correct: 0, incorrect: 0, unanswered: 0, completed: 0, active: null };
    const completed = new Set();
    let soloQuestions = [];
    let soloSessionId = null;
    let soloAward = null;
    const pvp = { matchId: null, matchStatus: null, state: null, userId: null, playerSlot: null, profile: null };
    let timerId = null;
    let holdInterval = null;
    let holdingButton = null;
    let holdStartedAt = 0;
    let holdActionMode = null;
    let pvpPollTimer = null;
    let pvpClockTimer = null;
    let pvpSyncBusy = false;
    let soloQuestionsLoading = false;
    let soloSelectionPending = false;
    let soloAnswerPending = false;
    let unsubscribeMatch = null;
    let secondsLeft = 30;
    let pvpPickDeadline = null;
    let pvpPickTurnKey = null;
    let pvpPickActionBusy = false;
    let authReady = null;

    const music = new Audio("../sfx/choice1.mov");
    music.loop = true;
    music.preload = "auto";
    music.addEventListener("error", () => {
        console.info("Jeopardy background music source unavailable in this browser.");
    });

    const preferences = loadPreferences();
    music.volume = preferences.musicVolume;
    music.muted = !preferences.musicEnabled;
    if (window.ChemAudio) {
        window.ChemAudio.setEnabled(preferences.effectsEnabled);
        window.ChemAudio.setVolume(preferences.effectsVolume);
    }

    const elements = {
        intro: document.getElementById("introScreen"),
        board: document.getElementById("boardScreen"),
        question: document.getElementById("questionScreen"),
        final: document.getElementById("finalScreen"),
        matchmaking: document.getElementById("matchmakingScreen"),
        pvpFinal: document.getElementById("pvpFinalScreen"),
        searchingPanel: document.getElementById("searchingPanel"),
        matchFoundPanel: document.getElementById("matchFoundPanel"),
        headerScore: document.getElementById("headerScore"),
        opponentScoreChip: document.getElementById("opponentScoreChip"),
        opponentName: document.getElementById("opponentName"),
        opponentScore: document.getElementById("opponentScore"),
        boardElement: document.getElementById("jeopardyBoard"),
        boardError: document.getElementById("boardGameError"),
        remaining: document.getElementById("remainingCount"),
        cluePickClock: document.getElementById("cluePickClock"),
        cluePickTime: document.getElementById("cluePickTime"),
        category: document.getElementById("questionCategory"),
        points: document.getElementById("questionPoints"),
        clue: document.getElementById("questionClue"),
        timer: document.getElementById("timerValue"),
        ring: document.getElementById("timerProgress"),
        form: document.getElementById("answerForm"),
        input: document.getElementById("answerInput"),
        submit: document.getElementById("submitAnswerButton"),
        result: document.getElementById("answerResult"),
        soloError: document.getElementById("soloError"),
        soloXpAward: document.getElementById("soloXpAward"),
        resultLabel: document.getElementById("resultLabel"),
        correctAnswer: document.getElementById("correctAnswerText"),
        continue: document.getElementById("continueButton"),
        holdButtons: Array.from(document.querySelectorAll(".hold-action-button")),
        holdStatuses: [
            document.getElementById("boardHoldStatus"),
            document.getElementById("questionHoldStatus")
        ],
        settings: document.getElementById("settingsDialog"),
        buzzStatus: document.getElementById("buzzStatus"),
        buzzButton: document.getElementById("buzzButton"),
        buzzPrompt: document.getElementById("buzzPrompt"),
        buzzTurnStatus: document.getElementById("buzzTurnStatus"),
        matchStatus: document.getElementById("matchmakingStatus"),
        matchError: document.getElementById("matchmakingError"),
        findMatch: document.getElementById("findMatchButton"),
        cancelMatch: document.getElementById("cancelMatchButton"),
        ready: document.getElementById("readyButton"),
        decline: document.getElementById("declineMatchButton")
    };

    function loadPreferences() {
        const defaults = {
            musicEnabled: true,
            effectsEnabled: window.ChemAudio ? window.ChemAudio.isEnabled() : true,
            musicVolume: 0.22,
            effectsVolume: 0.35
        };
        try {
            return { ...defaults, ...JSON.parse(localStorage.getItem(preferenceKey) || "{}") };
        } catch (error) {
            return defaults;
        }
    }

    function savePreferences() {
        preferences.musicVolume = Number(document.getElementById("musicVolume").value);
        preferences.musicEnabled = document.getElementById("musicToggle").checked;
        preferences.effectsEnabled = document.getElementById("effectsToggle").checked;
        preferences.effectsVolume = Number(document.getElementById("effectsVolume").value);
        music.volume = preferences.musicVolume;
        music.muted = !preferences.musicEnabled;
        localStorage.setItem(preferenceKey, JSON.stringify(preferences));
        if (window.ChemAudio) {
            window.ChemAudio.setEnabled(preferences.effectsEnabled);
            window.ChemAudio.setVolume(preferences.effectsVolume);
        }
    }

    function sfx(name) {
        if (preferences.effectsEnabled && window.ChemAudio) {
            window.ChemAudio.play(name);
        }
    }

    function getQuestion(category, pointValue) {
        return soloQuestions.find((question) => question.category === category && question.points === pointValue) || null;
    }

    function startMusic() {
        if (preferences.musicEnabled) {
            music.play().catch(() => {});
        }
    }

    function stopMusic() {
        music.pause();
        music.currentTime = 0;
    }

    function showOnly(screen) {
        const screens = [
            elements.intro, elements.board, elements.question, elements.final,
            elements.matchmaking, elements.pvpFinal
        ];
        const currentScreen = screens.find((element) => !element.hidden);
        if (currentScreen && currentScreen !== screen) cancelHoldAction();
        const wasVisible = screen && !screen.hidden;
        screens.forEach((element) => {
            element.hidden = element !== screen;
        });
        if (screen && !wasVisible) {
            screen.classList.remove("screen-arrive");
            void screen.offsetWidth;
            screen.classList.add("screen-arrive");
        }
    }

    function configureHoldActions() {
        const isPvp = pvp.matchId && pvp.matchStatus === "in_progress";
        const mode = isPvp ? "forfeit" : "give-up";
        if (mode === holdActionMode) return;
        holdActionMode = mode;
        const label = isPvp ? "Hold for 5 seconds to surrender" : "Hold for 5 seconds to give up";
        elements.holdButtons.forEach((button) => {
            button.dataset.action = isPvp ? "forfeit" : "give-up";
            button.querySelector(".hold-action-label").textContent = label;
        });
        elements.holdStatuses.forEach((status) => { status.textContent = ""; });
    }

    function cancelHoldAction() {
        if (holdInterval !== null) {
            window.clearInterval(holdInterval);
            holdInterval = null;
        }
        if (holdingButton) {
            holdingButton.style.setProperty("--hold-progress", "0");
            holdingButton = null;
        }
    }

    function startHoldAction(button) {
        if (button.disabled || holdingButton) return;
        holdingButton = button;
        holdStartedAt = performance.now();
        button.style.setProperty("--hold-progress", "0");
        holdInterval = window.setInterval(() => {
            const progress = Math.min(1, (performance.now() - holdStartedAt) / 5000);
            button.style.setProperty("--hold-progress", String(progress));
            if (progress === 1) {
                cancelHoldAction();
                completeHoldAction(button);
            }
        }, 40);
    }

    async function completeHoldAction(button) {
        elements.holdButtons.forEach((holdButton) => { holdButton.disabled = true; });
        elements.holdStatuses.forEach((status) => { status.textContent = ""; });
        if (button.dataset.action === "forfeit") {
            try {
                await pvpAction("forfeit", { matchId: pvp.matchId });
            } catch (error) {
                elements.holdStatuses.forEach((status) => {
                    status.textContent = `Could not surrender: ${error.message}`;
                });
            } finally {
                elements.holdButtons.forEach((holdButton) => { holdButton.disabled = false; });
            }
            return;
        }
        finishGame("You gave up");
        elements.holdButtons.forEach((holdButton) => { holdButton.disabled = false; });
    }

    elements.holdButtons.forEach((button) => {
        button.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            startHoldAction(button);
        });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach((eventName) => {
            button.addEventListener(eventName, cancelHoldAction);
        });
        button.addEventListener("keydown", (event) => {
            if (event.repeat || (event.key !== " " && event.key !== "Enter")) return;
            event.preventDefault();
            startHoldAction(button);
        });
        button.addEventListener("keyup", (event) => {
            if (event.key === " " || event.key === "Enter") cancelHoldAction();
        });
        button.addEventListener("blur", cancelHoldAction);
    });

    function resetHeaderForSolo() {
        elements.headerScore.parentElement.querySelector("span").textContent = "Score";
        elements.headerScore.textContent = String(state.score);
        elements.opponentScoreChip.hidden = true;
    }

    function renderBoard() {
        elements.boardElement.replaceChildren();
        categories.forEach((category) => {
            const heading = document.createElement("div");
            heading.className = "category-cell";
            heading.textContent = category;
            elements.boardElement.appendChild(heading);
        });
        points.forEach((pointValue, row) => {
            categories.forEach((category, column) => {
                const question = getQuestion(category, pointValue);
                const key = `${category}:${pointValue}`;
                const tile = document.createElement("button");
                tile.type = "button";
                tile.className = "clue-cell";
                tile.dataset.category = category;
                tile.dataset.points = String(pointValue);
                tile.dataset.position = String(row * categories.length + column);
                tile.setAttribute("aria-label", `${category}, ${pointValue} points`);
                if (!question || completed.has(key)) {
                    tile.disabled = true;
                    tile.classList.add("completed");
                    tile.setAttribute("aria-label", `${category}, ${pointValue} points, completed`);
                } else {
                    tile.textContent = `$${pointValue.toLocaleString("en-US")}`;
                }
                elements.boardElement.appendChild(tile);
            });
        });
        elements.remaining.textContent = String(categories.length * points.length - completed.size);
        const roundTitle = document.getElementById("roundTitle");
        if (roundTitle) roundTitle.textContent = "The board";
    }

    async function openQuestion(category, pointValue) {
        const question = getQuestion(category, pointValue);
        const key = `${category}:${pointValue}`;
        if (!question || completed.has(key) || soloSelectionPending) return;
        soloSelectionPending = true;
        try {
            await window.chemSecureApp.jeopardySoloAction("select", {
                sessionId: soloSessionId,
                position: question.position
            });
        } catch (error) {
            elements.boardError.textContent = error.message;
            elements.boardError.hidden = false;
            return;
        } finally {
            soloSelectionPending = false;
        }
        state.active = { category, pointValue, question, key };
        elements.category.textContent = category;
        elements.points.textContent = `$${pointValue.toLocaleString("en-US")}`;
        elements.clue.textContent = question.clue;
        elements.boardError.hidden = true;
        elements.soloError.hidden = true;
        elements.input.value = "";
        elements.input.disabled = false;
        elements.submit.disabled = false;
        elements.form.hidden = false;
        elements.buzzStatus.hidden = true;
        elements.result.hidden = true;
        configureHoldActions();
        showOnly(elements.question);
        sfx("openMenu");
        startMusic();
        window.setTimeout(() => {
            if (state.active && state.active.key === key) {
                elements.input.focus();
                startTimer();
            }
        }, 350);
    }

    function startTimer() {
        stopTimer();
        secondsLeft = 30;
        updateTimer();
        sfx("selectAnswer");
        timerId = window.setInterval(() => {
            secondsLeft -= 1;
            updateTimer();
            if (secondsLeft === 10) sfx("selectAnswer");
            if (secondsLeft === 5) sfx("closeMenu");
            if (secondsLeft <= 0) endQuestion(true);
        }, 1000);
    }

    function stopTimer() {
        if (timerId !== null) {
            window.clearInterval(timerId);
            timerId = null;
        }
    }

    function updateTimer() {
        elements.timer.textContent = String(Math.max(0, secondsLeft));
        const circumference = 326.73;
        elements.ring.style.strokeDashoffset = String(circumference * (1 - Math.max(0, secondsLeft) / 30));
        elements.ring.style.stroke = secondsLeft <= 5 ? "#f0b45a" : "#86c9bd";
    }

    async function endQuestion(timedOut) {
        if (!state.active || soloAnswerPending) return;
        stopTimer();
        const active = state.active;
        if (completed.has(active.key)) return;
        soloAnswerPending = true;
        elements.input.disabled = true;
        elements.submit.disabled = true;
        try {
            const result = await window.chemSecureApp.jeopardySoloAction("answer", {
                sessionId: soloSessionId,
                position: active.question.position,
                answer: timedOut ? "" : elements.input.value
            });
            completed.add(active.key);
            state.completed = completed.size;
            state.score = result.score;
            state.correct = result.correctCount;
            state.incorrect = result.incorrectCount;
            state.unanswered = result.unansweredCount;
            soloAward = result.award || soloAward;
            elements.headerScore.textContent = String(state.score);
            elements.resultLabel.textContent = result.timedOut ? "Time expired" : result.correct ? "Correct" : "Incorrect";
            elements.correctAnswer.textContent = result.correctAnswer ? `Correct answer: ${result.correctAnswer}` : "";
            elements.result.hidden = false;
            if (result.timedOut) {
                sfx("closeMenu");
            } else {
                sfx(result.correct ? "correctAnswer" : "wrongAnswer");
            }
            if (state.completed >= categories.length * points.length) {
                elements.continue.textContent = "View final score →";
            }
        } catch (error) {
            elements.soloError.textContent = error.message;
            elements.soloError.hidden = false;
            elements.input.disabled = false;
            elements.submit.disabled = false;
        } finally {
            soloAnswerPending = false;
        }
    }

    async function ensureSignedIn() {
        if (!window.chemSecureApp || !window.chemSecureApp.isConfigured()) {
            throw new Error("Jeopardy XP requires a configured Chem Game account. Return to the app and sign in first.");
        }
        if (authReady) await authReady;
        await window.chemSecureApp.start(
            (profile) => { pvp.profile = profile; pvp.userId = profile.id; },
            () => { pvp.profile = null; pvp.userId = null; },
            (message) => { pvp.profile = null; pvp.userId = null; pvp.authError = message; }
        );
        if (!pvp.profile || !pvp.userId) {
            throw new Error(pvp.authError || "Sign in to Chem Game before starting Jeopardy.");
        }
        window.chemSecureApp.startScreenTimeTracking();
    }

    function stopPvpPolling() {
        if (pvpPollTimer !== null) {
            window.clearInterval(pvpPollTimer);
            pvpPollTimer = null;
        }
    }

    function startPvpPolling() {
        stopPvpPolling();
        pvpPollTimer = window.setInterval(async () => {
            if (pvpSyncBusy || (!pvp.matchId && pvp.matchStatus !== "searching")) return;
            pvpSyncBusy = true;
            try {
                const response = pvp.matchId
                    ? await window.chemSecureApp.jeopardyPvpAction("sync", { matchId: pvp.matchId })
                    : await window.chemSecureApp.jeopardyPvpAction("queue");
                applyPvpResponse(response);
            } catch (error) {
                showMatchError(error.message);
            } finally {
                pvpSyncBusy = false;
            }
        }, 1500);
    }

    function startPvpClock() {
        if (pvpClockTimer !== null) window.clearInterval(pvpClockTimer);
        pvpClockTimer = window.setInterval(() => {
            if (!pvp.state) return;
            const startAt = pvp.state.start_at ? Date.parse(pvp.state.start_at) : 0;
            if (pvp.matchStatus === "in_progress" && startAt > Date.now()) {
                document.getElementById("roundTitle").textContent = `Game starts in ${Math.ceil((startAt - Date.now()) / 1000)}`;
            } else if (pvp.matchStatus === "in_progress" && startAt && !pvp.state.active &&
                document.getElementById("roundTitle").textContent.startsWith("Game starts in ")) {
                renderPvpBoard();
            }
            updatePvpPickTimer();
            updatePvpTimer();
        }, 250);
    }

    function showMatchError(message) {
        elements.matchError.textContent = message;
        elements.matchError.hidden = false;
    }

    async function pvpAction(action, payload) {
        if (!window.chemSecureApp) throw new Error("PvP services are unavailable.");
        const response = await window.chemSecureApp.jeopardyPvpAction(action, payload || {});
        applyPvpResponse(response);
        return response;
    }

    function subscribeToMatch(matchId) {
        if (unsubscribeMatch) {
            unsubscribeMatch();
            unsubscribeMatch = null;
        }
        window.chemSecureApp.subscribeJeopardyMatch(matchId, applyPvpRow, showMatchError)
            .then((unsubscribe) => { unsubscribeMatch = unsubscribe; })
            .catch((error) => showMatchError(error.message));
    }

    function applyPvpRow(row) {
        if (!row || row.id !== pvp.matchId) return;
        applyPvpResponse({
            queueStatus: "matched",
            matchId: row.id,
            status: row.status,
            state: row.public_state
        });
    }

    function applyPvpResponse(response) {
        if (!response) return;
        if (response.queueStatus === "searching") {
            pvp.matchId = null;
            pvp.matchStatus = "searching";
            pvp.state = null;
            elements.searchingPanel.hidden = false;
            elements.matchFoundPanel.hidden = true;
            elements.matchStatus.textContent = "Searching for another Chem Game student…";
            elements.findMatch.hidden = true;
            elements.cancelMatch.hidden = false;
            elements.matchError.hidden = true;
            elements.matchmaking.classList.add("searching");
            showOnly(elements.matchmaking);
            startMusic();
            if (pvpPollTimer === null) startPvpPolling();
            return;
        }
        if (response.queueStatus === "idle") {
            stopPvpPolling();
            if (unsubscribeMatch) {
                unsubscribeMatch();
                unsubscribeMatch = null;
            }
            pvp.matchId = null;
            pvp.matchStatus = "idle";
            pvp.state = null;
            elements.searchingPanel.hidden = false;
            elements.matchFoundPanel.hidden = true;
            elements.matchStatus.textContent = "Matchmaking is ready when you are.";
            elements.findMatch.hidden = false;
            elements.cancelMatch.hidden = true;
            elements.matchmaking.classList.remove("searching");
            showOnly(elements.matchmaking);
            return;
        }
        if (response.queueStatus !== "matched" || !response.state) return;

        if (response.matchId && pvp.matchId !== response.matchId) {
            pvp.matchId = response.matchId;
            subscribeToMatch(pvp.matchId);
            startPvpPolling();
        }
        pvp.matchStatus = response.status || response.state.status;
        pvp.state = response.state;
        if (response.playerSlot) pvp.playerSlot = response.playerSlot;
        elements.matchmaking.classList.remove("searching");
        if (pvp.matchStatus === "cancelled") {
            pvp.matchId = null;
            pvp.matchStatus = "searching";
            elements.searchingPanel.hidden = false;
            elements.matchFoundPanel.hidden = true;
            elements.matchStatus.textContent = "Your opponent left. Finding another student…";
            elements.findMatch.hidden = true;
            elements.cancelMatch.hidden = false;
            showOnly(elements.matchmaking);
            return;
        }
        if (pvp.matchStatus === "abandoned") {
            stopPvpPolling();
            pvp.matchId = null;
            pvp.matchStatus = "idle";
            elements.searchingPanel.hidden = false;
            elements.matchFoundPanel.hidden = true;
            elements.matchStatus.textContent = "The match ended because a player left. No match XP was awarded.";
            elements.findMatch.hidden = false;
            elements.cancelMatch.hidden = true;
            showOnly(elements.matchmaking);
            return;
        }
        if (pvp.matchStatus === "ready") {
            renderMatchFound();
        } else if (pvp.matchStatus === "in_progress") {
            startMusic();
            renderPvpGame();
        } else if (pvp.matchStatus === "finished") {
            renderPvpResults();
        }
    }

    function renderMatchFound() {
        const players = pvp.state.players || {};
        const mine = players[pvp.playerSlot] || {};
        const opponentSlot = pvp.playerSlot === "one" ? "two" : "one";
        const opponent = players[opponentSlot] || {};
        elements.searchingPanel.hidden = true;
        elements.matchFoundPanel.hidden = false;
        document.getElementById("myDisplayName").textContent = mine.name || pvp.profile?.display_name || "You";
        document.getElementById("opponentDisplayName").textContent = opponent.name || "Challenger";
        document.getElementById("myReadyStatus").textContent = mine.ready ? "Ready" : "Not ready";
        document.getElementById("opponentReadyStatus").textContent = opponent.ready ? "Ready" : "Not ready";
        document.getElementById("readyStatusText").textContent =
            mine.ready && opponent.ready ? "Both players are ready. The game is starting…" :
                opponent.ready ? "Your challenger is ready. Confirm to begin." :
                    mine.ready ? "You are ready. Waiting for your challenger…" :
                        "Confirm when you are ready to play.";
        elements.ready.disabled = Boolean(mine.ready);
        elements.ready.textContent = mine.ready ? "Ready confirmed" : "I'm ready →";
        elements.ready.hidden = Boolean(mine.ready);
        elements.decline.hidden = false;
        showOnly(elements.matchmaking);
    }

    function renderPvpBoard() {
        const stateNow = pvp.state;
        const players = stateNow.players || {};
        const mine = players[pvp.playerSlot] || {};
        const opponentSlot = pvp.playerSlot === "one" ? "two" : "one";
        const opponent = players[opponentSlot] || {};
        elements.headerScore.parentElement.querySelector("span").textContent = mine.name || "You";
        elements.headerScore.textContent = String(mine.score || 0);
        elements.opponentName.textContent = opponent.name || "Opponent";
        elements.opponentScore.textContent = String(opponent.score || 0);
        elements.opponentScoreChip.hidden = false;
        const done = Array.isArray(stateNow.answered_positions) ? stateNow.answered_positions : [];
        elements.boardElement.replaceChildren();
        const gameStarting = stateNow.start_at && Date.parse(stateNow.start_at) > Date.now();
        const nextTurn = stateNow.next_turn || "one";
        const isMyTurn = nextTurn === pvp.playerSlot;
        const canPickClue = !gameStarting && !stateNow.active && isMyTurn;
        if (canPickClue) {
            const turnKey = `${pvp.matchId}:${nextTurn}:${done.length}`;
            if (turnKey !== pvpPickTurnKey) {
                pvpPickTurnKey = turnKey;
                pvpPickDeadline = Date.now() + 30000;
            }
            elements.cluePickClock.hidden = false;
        } else {
            pvpPickTurnKey = null;
            pvpPickDeadline = null;
            elements.cluePickClock.hidden = true;
            elements.cluePickClock.classList.remove("is-urgent");
        }

        categories.forEach((category) => {
            const heading = document.createElement("div");
            heading.className = "category-cell";
            heading.textContent = category;
            elements.boardElement.appendChild(heading);
        });
        points.forEach((pointValue, row) => {
            categories.forEach((category, column) => {
                const position = row * categories.length + column;
                const tile = document.createElement("button");
                tile.type = "button";
                tile.className = "clue-cell";
                tile.dataset.position = String(position);
                tile.setAttribute("aria-label", `${category}, ${pointValue} points`);
                if (done.includes(position) || stateNow.active) {
                    tile.disabled = true;
                    tile.classList.add("completed");
                    tile.setAttribute("aria-label", `${category}, ${pointValue} points, unavailable`);
                } else if (gameStarting) {
                    tile.disabled = true;
                    tile.classList.add("starting");
                    tile.textContent = `$${pointValue.toLocaleString("en-US")}`;
                } else if (!isMyTurn) {
                    tile.disabled = true;
                    tile.classList.add("waiting-turn");
                    tile.setAttribute("aria-label", `${category}, ${pointValue} points, waiting for opponent`);
                    tile.textContent = `$${pointValue.toLocaleString("en-US")}`;
                } else {
                    tile.textContent = `$${pointValue.toLocaleString("en-US")}`;
                }
                elements.boardElement.appendChild(tile);
            });
        });
        elements.remaining.textContent = String(25 - done.length);
        const roundTitle = document.getElementById("roundTitle");
        if (stateNow.start_at && Date.parse(stateNow.start_at) > Date.now()) {
            roundTitle.textContent = `Broadcast starts in ${Math.ceil((Date.parse(stateNow.start_at) - Date.now()) / 1000)}s`;
        } else {
            roundTitle.replaceChildren();
            const badge = document.createElement("span");
            badge.className = isMyTurn ? "pvp-turn-indicator turn-active" : "pvp-turn-indicator turn-waiting";
            badge.textContent = isMyTurn ? "⚡ Your turn" : `⏳ ${opponent.name || "Opponent"}'s turn`;
            const text = document.createTextNode(isMyTurn ? " Choose a clue" : " Waiting for clue selection…");
            roundTitle.append(badge, text);
        }
        elements.buzzStatus.hidden = true;
        elements.form.hidden = false;
        elements.result.hidden = true;
        showOnly(elements.board);
    }

    function renderPvpGame() {
        if (!pvp.state) return;
        configureHoldActions();
        const active = pvp.state.active;
        if (!active || active === null) {
            elements.headerScore.parentElement.querySelector("span").textContent =
                pvp.state.players[pvp.playerSlot]?.name || "You";
            elements.headerScore.textContent = String(pvp.state.players[pvp.playerSlot]?.score || 0);
            renderPvpBoard();
            return;
        }
        elements.headerScore.parentElement.querySelector("span").textContent =
            pvp.state.players[pvp.playerSlot]?.name || "You";
        elements.headerScore.textContent = String(pvp.state.players[pvp.playerSlot]?.score || 0);
        const opponentSlot = pvp.playerSlot === "one" ? "two" : "one";
        elements.opponentName.textContent = pvp.state.players[opponentSlot]?.name || "Opponent";
        elements.opponentScore.textContent = String(pvp.state.players[opponentSlot]?.score || 0);
        elements.opponentScoreChip.hidden = false;
        elements.category.textContent = active.category;
        elements.points.textContent = `$${Number(active.points).toLocaleString("en-US")}`;
        elements.clue.textContent = active.clue;
        elements.form.hidden = true;
        elements.input.disabled = true;
        elements.submit.disabled = true;
        elements.result.hidden = true;
        elements.buzzStatus.hidden = false;
        const phase = pvp.state.phase;
        const mine = pvp.state.players[pvp.playerSlot] || {};
        const firstBuzzer = active.first_buzzer;
        const mineMayBuzz = phase === "buzz" || (phase === "steal" && firstBuzzer !== pvp.playerSlot);
        elements.buzzButton.hidden = !mineMayBuzz;
        elements.buzzButton.disabled = !mineMayBuzz || Boolean(active.buzzed_by);
        elements.buzzPrompt.textContent = phase === "steal" ? "Steal the clue!" : "Buzz in!";
        if (phase === "answer" && active.buzzed_by !== pvp.playerSlot) {
            elements.buzzTurnStatus.textContent = `${pvp.state.players[active.buzzed_by]?.name || "Your opponent"} is answering…`;
        } else if (phase === "steal" && firstBuzzer === pvp.playerSlot) {
            elements.buzzTurnStatus.textContent = "Waiting for your opponent to steal…";
        } else {
            elements.buzzTurnStatus.textContent = "";
        }
        if (phase === "answer" && active.buzzed_by === pvp.playerSlot) {
            elements.buzzStatus.hidden = true;
            elements.form.hidden = false;
            elements.input.disabled = false;
            elements.submit.disabled = false;
            elements.input.focus();
        }
        if (phase === "result") {
            elements.buzzStatus.hidden = true;
            elements.result.hidden = false;
            elements.resultLabel.textContent = active.was_correct ? "Correct answer" : "Clue resolved";
            elements.correctAnswer.textContent = `Correct answer: ${active.correct_answer}`;
            elements.continue.textContent = "Next clue →";
        } else if (pvp.state.feedback && phase === "steal") {
            elements.buzzTurnStatus.textContent = pvp.state.feedback;
        }
        showOnly(elements.question);
        updatePvpTimer();
    }

    function updatePvpTimer() {
        if (!pvp.state || !pvp.state.active || pvp.state.phase === "result") return;
        const active = pvp.state.active;
        const total = pvp.state.phase === "buzz" ? 30 : 10;
        const remaining = Math.max(0, Math.ceil((Date.parse(active.deadline) - Date.now()) / 1000));
        elements.timer.textContent = String(remaining);
        elements.ring.style.strokeDashoffset = String(326.73 * (1 - Math.min(1, remaining / total)));
        elements.ring.style.stroke = remaining <= 5 ? "#f0b45a" : "#86c9bd";
        if (remaining === 0 && !pvpSyncBusy && pvp.matchId) {
            pvpSyncBusy = true;
            window.chemSecureApp.jeopardyPvpAction("sync", { matchId: pvp.matchId })
                .then(applyPvpResponse)
                .catch((error) => showMatchError(error.message))
                .finally(() => { pvpSyncBusy = false; });
        }
    }

    function updatePvpPickTimer() {
        if (elements.board.hidden || pvp.matchStatus !== "in_progress" ||
            !pvp.state || pvp.state.active || pvpPickDeadline === null) return;
        const remaining = Math.max(0, Math.ceil((pvpPickDeadline - Date.now()) / 1000));
        elements.cluePickTime.textContent = String(remaining);
        elements.cluePickClock.classList.toggle("is-urgent", remaining <= 5);
        if (remaining > 0 || pvpPickActionBusy) return;

        const answered = Array.isArray(pvp.state.answered_positions) ? pvp.state.answered_positions : [];
        const available = Array.from({ length: 25 }, (_, position) => position)
            .filter((position) => !answered.includes(position));
        if (!available.length) return;
        const position = available[Math.floor(Math.random() * available.length)];
        selectPvpClue(position, true);
    }

    async function selectPvpClue(position, automatic = false) {
        if (pvpPickActionBusy || !pvp.matchId) return;
        pvpPickActionBusy = true;
        pvpPickDeadline = null;
        elements.cluePickTime.textContent = automatic ? "…" : "—";
        try {
            const response = await pvpAction("select", { matchId: pvp.matchId, position });
            elements.boardError.hidden = true;
            if (response.state?.active) sfx("openMenu");
        } catch (error) {
            showMatchError(error.message);
            elements.boardError.textContent = error.message;
            elements.boardError.hidden = false;
            if (pvp.matchStatus === "in_progress" && !pvp.state?.active) {
                pvpPickDeadline = Date.now() + 30000;
            }
        } finally {
            pvpPickActionBusy = false;
        }
    }

    function renderPvpResults() {
        stopPvpPolling();
        stopMusic();
        const awards = pvp.state.awards || [];
        const players = pvp.state.players || {};
        const one = players.one || {};
        const two = players.two || {};
        const a = Number(one.score || 0);
        const b = Number(two.score || 0);
        const forfeitedBy = pvp.state.forfeited_by;
        const forfeitedSlot = forfeitedBy === "one" || forfeitedBy === "two" ? forfeitedBy : null;
        const winner = forfeitedSlot === "one" ? two : one;
        const title = forfeitedSlot
            ? `${winner.name || "Your opponent"} wins by forfeit!`
            : a === b ? "It's a tie!" : `${a > b ? one.name : two.name} wins!`;
        document.getElementById("pvpWinnerTitle").textContent = title;
        document.getElementById("scoreDifference").textContent = forfeitedSlot
            ? `${(forfeitedSlot === "one" ? one : two).name || "A player"} surrendered. Final scores: ${a}–${b}.`
            : `Final margin: ${Math.abs(a - b)} points`;
        document.getElementById("resultPlayerOneName").textContent = one.name || "Player one";
        document.getElementById("resultPlayerOneScore").textContent = String(a);
        document.getElementById("resultPlayerOneStats").textContent = `${one.correct || 0} correct · ${one.incorrect || 0} incorrect`;
        document.getElementById("resultPlayerTwoName").textContent = two.name || "Player two";
        document.getElementById("resultPlayerTwoScore").textContent = String(b);
        document.getElementById("resultPlayerTwoStats").textContent = `${two.correct || 0} correct · ${two.incorrect || 0} incorrect`;
        document.getElementById("resultPlayerOneXp").textContent = formatAward(awards.find((award) => award.slot === "one"));
        document.getElementById("resultPlayerTwoXp").textContent = formatAward(awards.find((award) => award.slot === "two"));
        showOnly(elements.pvpFinal);
    }

    function formatAward(award) {
        if (!award) return "XP award unavailable";
        return `Base ${award.baseXp} × ${award.matchMultiplier} match × ${award.lessonMultiplier} lesson = ${award.awardedXp} XP`;
    }

    async function beginMatchmaking() {
        elements.matchError.hidden = true;
        elements.matchStatus.textContent = "Connecting to Chem Game matchmaking…";
        try {
            await ensureSignedIn();
            const response = await window.chemSecureApp.jeopardyPvpAction("queue");
            applyPvpResponse(response);
        } catch (error) {
            showMatchError(error.message);
            elements.matchStatus.textContent = "Sign in to Chem Game to play PvP.";
        }
    }

    async function startSoloGame() {
        if (soloQuestionsLoading) return;
        soloQuestionsLoading = true;
        try {
            await ensureSignedIn();
            const response = await window.chemSecureApp.jeopardySoloAction("start");
            soloSessionId = response.sessionId;
            soloQuestions = response.questions;
            soloAward = null;
            completed.clear();
            state.score = 0;
            state.correct = 0;
            state.incorrect = 0;
            state.unanswered = 0;
            state.completed = 0;
            state.active = null;
            elements.soloXpAward.hidden = true;
            elements.soloError.hidden = true;
            elements.boardError.hidden = true;
            resetHeaderForSolo();
            sfx("openMenu");
            startMusic();
            configureHoldActions();
            showOnly(elements.board);
            renderBoard();
        } catch (error) {
            document.getElementById("introDialogue").textContent = error.message;
        } finally {
            soloQuestionsLoading = false;
        }
    }

    document.getElementById("startGameButton").addEventListener("click", async () => {
        document.getElementById("startGameButton").disabled = true;
        await startSoloGame();
        document.getElementById("startGameButton").disabled = false;
    });

    document.getElementById("pvpModeButton").addEventListener("click", async () => {
        elements.searchingPanel.hidden = false;
        elements.matchFoundPanel.hidden = true;
        elements.findMatch.hidden = false;
        elements.cancelMatch.hidden = true;
        elements.matchStatus.textContent = "Find another authenticated Chem Game student and compete on the same board.";
        elements.matchError.hidden = true;
        showOnly(elements.matchmaking);
    });

    elements.findMatch.addEventListener("click", beginMatchmaking);
    elements.cancelMatch.addEventListener("click", async () => {
        try {
            await pvpAction("decline", { matchId: pvp.matchId });
        } catch (error) {
            showMatchError(error.message);
        }
    });
    elements.decline.addEventListener("click", async () => {
        try {
            await pvpAction("decline", { matchId: pvp.matchId });
        } catch (error) {
            showMatchError(error.message);
        }
    });
    elements.ready.addEventListener("click", async () => {
        elements.ready.disabled = true;
        try {
            await pvpAction("ready", { matchId: pvp.matchId });
        } catch (error) {
            elements.ready.disabled = false;
            showMatchError(error.message);
        }
    });

    elements.boardElement.addEventListener("click", async (event) => {
        const tile = event.target.closest(".clue-cell");
        if (!tile || tile.disabled) return;
        sfx("selectAnswer");
        if (pvp.matchStatus === "in_progress" && pvp.matchId) {
            await selectPvpClue(Number(tile.dataset.position));
            return;
        }
        await openQuestion(tile.dataset.category, Number(tile.dataset.points));
    });

    elements.buzzButton.addEventListener("click", async () => {
        elements.buzzButton.disabled = true;
        sfx("selectAnswer");
        try {
            await pvpAction("buzz", { matchId: pvp.matchId });
        } catch (error) {
            elements.buzzButton.disabled = false;
            showMatchError(error.message);
        }
    });

    elements.form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (pvp.matchStatus === "in_progress" && pvp.matchId) {
            if (!elements.input.value.trim()) {
                elements.input.focus();
                return;
            }
            elements.input.disabled = true;
            elements.submit.disabled = true;
            sfx("selectAnswer");
            try {
                await pvpAction("answer", { matchId: pvp.matchId, answer: elements.input.value });
            } catch (error) {
                elements.input.disabled = false;
                elements.submit.disabled = false;
                showMatchError(error.message);
            }
            return;
        }
        if (!state.active || completed.has(state.active.key)) return;
        if (!elements.input.value.trim()) {
            elements.input.focus();
            return;
        }
        sfx("selectAnswer");
        endQuestion(false);
    });

    elements.continue.addEventListener("click", async () => {
        sfx("closeMenu");
        if (pvp.matchStatus === "in_progress" && pvp.matchId) {
            try {
                await pvpAction("next", { matchId: pvp.matchId });
            } catch (error) {
                showMatchError(error.message);
            }
            return;
        }
        state.active = null;
        if (completed.size >= categories.length * points.length) {
            finishGame();
        } else {
            renderBoard();
            showOnly(elements.board);
        }
    });

    function formatSoloAward(award) {
        return `Base ${award.baseXp} × ${Number(award.soloMultiplier).toFixed(1)} solo × ${award.lessonMultiplier} lesson × ${award.repeatMultiplier} repeat = ${award.awardedXp} XP earned`;
    }

    async function finishGame(title = "Final score") {
        stopTimer();
        let finishError = null;
        if (soloSessionId) {
            try {
                await window.chemSecureApp.jeopardySoloAction("finish", { sessionId: soloSessionId });
            } catch (error) {
                finishError = error.message;
            }
        }
        stopMusic();
        showOnly(elements.final);
        document.getElementById("finalEyebrow").textContent = title === "You gave up" ? "GAME ENDED" : "GAME COMPLETE";
        document.getElementById("finalTitle").textContent = title;
        document.getElementById("finalScore").textContent = String(state.score);
        document.getElementById("correctCount").textContent = String(state.correct);
        document.getElementById("incorrectCount").textContent = String(state.incorrect);
        document.getElementById("unansweredCount").textContent = String(state.unanswered);
        document.getElementById("completedCount").textContent = String(state.completed);
        if (soloAward) {
            elements.soloXpAward.textContent = formatSoloAward(soloAward);
            elements.soloXpAward.hidden = false;
        } else if (title === "You gave up") {
            elements.soloXpAward.textContent = "Finish all 25 clues to earn Jeopardy XP.";
            elements.soloXpAward.hidden = false;
        }
        if (finishError) {
            elements.soloXpAward.textContent = `Could not save your game: ${finishError}`;
            elements.soloXpAward.hidden = false;
        }
        sfx("completeLesson");
    }

    document.getElementById("playAgainButton").addEventListener("click", () => {
        stopTimer();
        startSoloGame();
    });

    document.getElementById("settingsButton").addEventListener("click", () => {
        document.getElementById("musicToggle").checked = preferences.musicEnabled;
        document.getElementById("effectsToggle").checked = preferences.effectsEnabled;
        document.getElementById("musicVolume").value = String(preferences.musicVolume);
        document.getElementById("effectsVolume").value = String(preferences.effectsVolume);
        elements.settings.showModal();
    });
    document.getElementById("closeSettingsButton").addEventListener("click", () => elements.settings.close());
    ["musicToggle", "effectsToggle", "musicVolume", "effectsVolume"].forEach((id) => {
        document.getElementById(id).addEventListener("change", savePreferences);
    });

    async function initializeAuth() {
        if (!window.chemSecureApp || !window.chemSecureApp.isConfigured()) return;
        try {
            await window.chemSecureApp.start(
                (profile) => { pvp.profile = profile; pvp.userId = profile.id; },
                () => { pvp.profile = null; pvp.userId = null; },
                (message) => { pvp.authError = message; }
            );
            if (pvp.profile) {
                window.chemSecureApp.startScreenTimeTracking();
            }
        } catch (error) {
            pvp.authError = error.message;
        }
    }

    window.addEventListener("pagehide", () => {
        stopTimer();
        stopPvpPolling();
        stopMusic();
        if (pvp.matchId && pvp.matchStatus !== "finished") {
            window.chemSecureApp?.jeopardyPvpAction("decline", { matchId: pvp.matchId }).catch(() => {});
        }
        if (unsubscribeMatch) unsubscribeMatch();
        if (pvpClockTimer !== null) window.clearInterval(pvpClockTimer);
    });

    renderBoard();
    startPvpClock();
    authReady = initializeAuth();
})();
