(function () {
    const config = window.STEMCHEM_SUPABASE_CONFIG || {};
    const configured = Boolean(config.url && config.anonKey && window.supabase);
    const client = configured
        ? window.supabase.createClient(config.url, config.anonKey, {
            auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
        })
        : null;
    let activeUserId = null;
    let activeUserRole = null;
    let activeAvatarPath = null;
    let loadingUserId = null;
    let presenceHeartbeatTimer = null;
    let presenceHeartbeatInFlight = false;
    let standaloneScreenTimeTracker = null;
    let authListenerStarted = false;
    let onAuthenticated = () => {};
    let onSignedOut = () => {};
    let onAuthError = () => {};
    let leaderboardChannel = null;
    let leaderboardRefreshTimer = null;
    let jeopardyMatchChannel = null;
    let onLeaderboardChange = () => {};
    let onLeaderboardError = () => {};

    function usernameEmail(studentId) {
        const normalized = String(studentId || "").trim().toLowerCase();
        if (!/^(?!.*\.\.)[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/.test(normalized)) {
            throw new Error("Enter the assigned student ID using 3–32 letters, numbers, dots, underscores, or hyphens.");
        }
        return `${normalized}@students.chemgame.invalid`;
    }

    function ensureConfigured() {
        if (!client) {
            throw new Error("Supabase is not configured yet. Add the project URL and public anon key to supabase-config.js.");
        }
        return client;
    }

    function createAvatarId() {
        if (window.crypto?.randomUUID) {
            return window.crypto.randomUUID();
        }
        if (!window.crypto?.getRandomValues) {
            throw new Error("This browser cannot securely create a profile picture upload ID.");
        }
        const bytes = window.crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 15) | 64;
        bytes[8] = (bytes[8] & 63) | 128;
        return [...bytes].map((byte, index) => {
            const value = byte.toString(16).padStart(2, "0");
            return [4, 6, 8, 10].includes(index) ? `-${value}` : value;
        }).join("");
    }

    async function clearLeaderboard() {
        if (client && leaderboardChannel) {
            await client.removeChannel(leaderboardChannel);
            leaderboardChannel = null;
        }
        if (client && jeopardyMatchChannel) {
            await client.removeChannel(jeopardyMatchChannel);
            jeopardyMatchChannel = null;
        }
        if (leaderboardRefreshTimer !== null) {
            window.clearInterval(leaderboardRefreshTimer);
            leaderboardRefreshTimer = null;
        }
        onLeaderboardChange = () => {};
        onLeaderboardError = () => {};
    }

    class StandaloneScreenTimeTracker {
        constructor(userId) {
            this.userId = userId;
            this.pendingSeconds = 0;
            this.sessionStart = null;
            this.lastActivity = Date.now();
            this.isCounting = false;
            this.isSaving = false;
            this.boundActivity = this.onActivity.bind(this);
            this.boundBlur = () => { this.lastActivity = Date.now(); };
            this.boundVisibilityChange = this.onVisibilityChange.bind(this);
            this.boundPageHide = this.onPageHide.bind(this);
            this.start();
        }

        start() {
            const activityEvents = ["mousemove", "keydown", "scroll", "click", "touchstart"];
            activityEvents.forEach((event) => {
                document.addEventListener(event, this.boundActivity, true);
            });
            document.addEventListener("visibilitychange", this.boundVisibilityChange, false);
            window.addEventListener("blur", this.boundBlur, false);
            window.addEventListener("pagehide", this.boundPageHide, false);
            this.inactivityCheckInterval = window.setInterval(() => this.checkInactivity(), 30000);
            this.saveInterval = window.setInterval(() => this.savePending(), 60000);
            this.resume();
        }

        stop() {
            this.pause();
            this.savePending();
            document.removeEventListener("visibilitychange", this.boundVisibilityChange, false);
            window.removeEventListener("blur", this.boundBlur, false);
            window.removeEventListener("pagehide", this.boundPageHide, false);
            ["mousemove", "keydown", "scroll", "click", "touchstart"].forEach((event) => {
                document.removeEventListener(event, this.boundActivity, true);
            });
            window.clearInterval(this.inactivityCheckInterval);
            window.clearInterval(this.saveInterval);
        }

        onActivity() {
            this.lastActivity = Date.now();
            if (!this.isCounting) {
                this.resume();
            }
        }

        onVisibilityChange() {
            if (document.hidden) {
                this.pause();
            } else {
                this.lastActivity = Date.now();
                this.resume();
            }
        }

        onPageHide() {
            this.pause();
            this.savePending();
        }

        checkInactivity() {
            if (this.isCounting && Date.now() - this.lastActivity > 5 * 60 * 1000) {
                this.pause();
            }
        }

        resume() {
            if (this.isCounting || document.hidden) {
                return;
            }
            this.isCounting = true;
            this.sessionStart = Date.now();
        }

        pause() {
            if (!this.isCounting) {
                return;
            }
            this.tick();
            this.isCounting = false;
            this.sessionStart = null;
            this.savePending();
        }

        tick() {
            if (!this.isCounting || this.sessionStart === null) {
                return;
            }
            const now = Date.now();
            this.pendingSeconds += Math.floor((now - this.sessionStart) / 1000);
            this.sessionStart = now;
        }

        async savePending() {
            this.tick();
            const seconds = this.pendingSeconds;
            if (seconds <= 0 || this.isSaving) {
                return;
            }
            this.isSaving = true;
            try {
                await callFunction("learning", { action: "save_screen_time", seconds });
                this.pendingSeconds = Math.max(0, this.pendingSeconds - seconds);
            } catch (error) {
                console.warn("Could not save game screen time; it will retry while this page remains open.", error);
            } finally {
                this.isSaving = false;
            }
        }
    }

    function stopStandaloneScreenTimeTracking() {
        if (standaloneScreenTimeTracker) {
            standaloneScreenTimeTracker.stop();
            standaloneScreenTimeTracker = null;
        }
    }

    function startScreenTimeTracking() {
        if (!activeUserId || activeUserRole !== "student") {
            throw new Error("Sign in as an active student before tracking game screen time.");
        }
        if (standaloneScreenTimeTracker?.userId === activeUserId) {
            return;
        }
        stopStandaloneScreenTimeTracking();
        standaloneScreenTimeTracker = new StandaloneScreenTimeTracker(activeUserId);
    }

    function stopPresenceHeartbeat() {
        if (presenceHeartbeatTimer !== null) {
            window.clearInterval(presenceHeartbeatTimer);
            presenceHeartbeatTimer = null;
        }
    }

    async function sendPresenceHeartbeat() {
        if (!activeUserId || document.visibilityState === "hidden" || presenceHeartbeatInFlight) {
            return;
        }
        presenceHeartbeatInFlight = true;
        try {
            await callFunction("learning", { action: "presence_heartbeat" });
        } catch (error) {
            console.error("Could not update student presence.", error);
        } finally {
            presenceHeartbeatInFlight = false;
        }
    }

    function startPresenceHeartbeat() {
        stopPresenceHeartbeat();
        sendPresenceHeartbeat();
        presenceHeartbeatTimer = window.setInterval(sendPresenceHeartbeat, 30000);
    }

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            sendPresenceHeartbeat();
        }
    });

    async function callFunction(name, body) {
        const { data, error } = await ensureConfigured().functions.invoke(name, { body });
        if (error) {
            let details = data && data.error;
            if (!details && error.context instanceof Response) {
                try {
                    details = (await error.context.clone().json()).error;
                } catch (parseError) {
                    console.error("Could not read the secure server error response.", parseError);
                }
            }
            throw new Error(details || error.message || "The secure server request failed.");
        }
        if (data && data.error) {
            throw new Error(data.error);
        }
        return data;
    }

    async function hydrateSession(session) {
        if (!session) {
            stopPresenceHeartbeat();
            stopStandaloneScreenTimeTracking();
            activeUserId = null;
            activeUserRole = null;
            activeAvatarPath = null;
            loadingUserId = null;
            await clearLeaderboard();
            onSignedOut();
            return;
        }
        if (activeUserId === session.user.id || loadingUserId === session.user.id) {
            return;
        }

        loadingUserId = session.user.id;
        try {
            const db = ensureConfigured();
            const { data: profile, error: profileError } = await db
                .from("profiles")
                .select("id, student_id, display_name, role, is_active, avatar_path")
                .eq("id", session.user.id)
                .single();
            if (profileError?.code === "42703" || profileError?.code === "PGRST204") {
                throw new Error("The database is missing shared profile-picture support. Apply the latest Supabase migration, then sign in again.");
            }
            if (profileError || !profile || !profile.is_active) {
                throw new Error("This account is not active. Contact the researcher if you think this is a mistake.");
            }

            const { data: progress, error: progressError } = await db
                .from("student_progress")
                .select("total_xp, daily_xp, daily_date, completed_topics, activity_dates, learning_progress, game_xp_multiplier")
                .eq("user_id", session.user.id)
                .single();
            if (progressError || !progress) {
                console.error("Could not load the signed-in ac  count's progress record.", progressError);
                if (progressError?.code === "PGRST116") {
                    throw new Error("This account has no progress record yet. Run the updated supabase/schema.sql to create progress records for existing accounts, then sign in again.");
                }
                if (progressError?.code === "42703" || progressError?.code === "PGRST204") {
                    throw new Error("The database is missing the new learning progress column. Run the updated supabase/schema.sql, then sign in again.");
                }
                throw new Error(`Your learning progress could not be loaded${progressError?.message ? `: ${progressError.message}` : ". Please try signing in again."}`);
            }

            activeUserId = session.user.id;
            activeUserRole = profile.role;
            activeAvatarPath = profile.avatar_path;
            if (profile.role === "student") {
                startPresenceHeartbeat();
            } else {
                stopPresenceHeartbeat();
            }
            onAuthenticated(profile, progress);
        } catch (error) {
            stopPresenceHeartbeat();
            stopStandaloneScreenTimeTracking();
            activeUserId = null;
            activeUserRole = null;
            activeAvatarPath = null;
            onAuthError(error.message);
            await ensureConfigured().auth.signOut();
        } finally {
            loadingUserId = null;
        }
    }

    async function start(authenticated, signedOut, authError) {
        onAuthenticated = authenticated;
        onSignedOut = signedOut;
        onAuthError = authError;
        if (!configured) {
            onAuthError("Supabase is not configured yet. Add the project URL and public anon key to supabase-config.js.");
            return;
        }
        if (!authListenerStarted) {
            client.auth.onAuthStateChange((event, session) => {
                if (event === "SIGNED_OUT") {
                    stopPresenceHeartbeat();
                    stopStandaloneScreenTimeTracking();
                    activeUserId = null;
                    activeUserRole = null;
                    activeAvatarPath = null;
                    clearLeaderboard().finally(onSignedOut);
                    return;
                }
                if (session) {
                    window.setTimeout(() => hydrateSession(session), 0);
                }
            });
            authListenerStarted = true;
        }
        const { data, error } = await client.auth.getSession();
        if (error) {
            onAuthError("Could not restore your saved session. Please sign in again.");
            return;
        }
        await hydrateSession(data.session);
    }

    async function signIn(studentId, password) {
        const db = ensureConfigured();
        const { data, error } = await db.auth.signInWithPassword({
            email: usernameEmail(studentId),
            password
        });
        if (error || !data.session) {
            throw new Error("Student ID or password is incorrect, or the account is inactive.");
        }
        await hydrateSession(data.session);
    }

    async function signOut() {
        const { error } = await ensureConfigured().auth.signOut({ scope: "local" });
        if (error) {
            throw new Error(`Could not log out: ${error.message}`);
        }
    }

    async function startQuiz(topic) {
        return callFunction("quiz", { action: "start", topic: topic || null });
    }

    async function submitAnswer(sessionId, questionId, answer) {
        return callFunction("quiz", { action: "answer", sessionId, questionId, answer });
    }

    async function startSpecializedQuiz() {
        return callFunction("quiz", { action: "start_specialized" });
    }

    async function submitSpecializedAnswer(sessionId, questionId, selectedOption) {
        return callFunction("quiz", {
            action: "answer_specialized",
            sessionId,
            questionId,
            selectedOption
        });
    }

    async function updateLearning(action, payload) {
        return callFunction("learning", { action, ...payload });
    }

    async function updatePassword(password) {
        if (typeof password !== "string" || password.length < 6) {
            throw new Error("Use a password with at least 6 characters.");
        }
        const { error } = await ensureConfigured().auth.updateUser({ password });
        if (error) {
            throw new Error(error.message);
        }
    }

    async function updateDisplayName(displayName) {
        const name = typeof displayName === "string" ? displayName.trim() : "";
        if (name.length < 1 || name.length > 60) {
            throw new Error("Display names must contain 1–60 characters.");
        }
        if (!activeUserId) {
            throw new Error("Sign in again before changing your display name.");
        }
        const { data, error } = await ensureConfigured()
            .from("profiles")
            .update({ display_name: name })
            .eq("id", activeUserId)
            .select("id, display_name")
            .single();
        if (error || !data) {
            throw new Error(error?.message || "Could not update your display name.");
        }
        return data;
    }

    async function signProfileAvatarPaths(paths) {
        const uniquePaths = [...new Set(paths.filter((path) =>
            typeof path === "string" && path.startsWith("avatars/")
        ))];
        if (!uniquePaths.length) {
            return {};
        }
        const { data, error } = await ensureConfigured()
            .storage.from("student-avatars")
            .createSignedUrls(uniquePaths, 3600);
        if (error) {
            throw new Error(`Could not load profile pictures: ${error.message}`);
        }
        return Object.fromEntries((data || [])
            .filter((entry) => entry.path && entry.signedUrl)
            .map((entry) => [entry.path, new URL(entry.signedUrl, config.url).href]));
    }

    async function profileAvatarUrls(paths) {
        return signProfileAvatarPaths(Array.isArray(paths) ? paths : []);
    }

    async function persistAvatarPath(avatarPath) {
        if (!activeUserId) {
            throw new Error("Sign in again before changing your profile picture.");
        }
        const db = ensureConfigured();
        const previousPath = activeAvatarPath;
        const { data, error } = await db
            .from("profiles")
            .update({ avatar_path: avatarPath })
            .eq("id", activeUserId)
            .select("id, avatar_path")
            .single();
        if (error || !data) {
            throw new Error(error?.message || "Could not save your profile picture.");
        }
        activeAvatarPath = data.avatar_path;
        let cleanupError = null;
        if (previousPath && previousPath !== data.avatar_path && previousPath.startsWith("avatars/")) {
            const { error: removeError } = await db.storage
                .from("student-avatars")
                .remove([previousPath]);
            if (removeError) {
                cleanupError = removeError.message;
                console.error("Could not remove the previous profile picture.", removeError);
            }
        }
        return { ...data, cleanupError };
    }

    async function setProfileAvatar(avatarPath) {
        const presets = [
            "preset:blue", "preset:green", "preset:orange",
            "preset:pink", "preset:purple", "preset:red"
        ];
        if (avatarPath !== null && !presets.includes(avatarPath)) {
            throw new Error("Choose one of the available profile pictures.");
        }
        return persistAvatarPath(avatarPath);
    }

    async function uploadProfileAvatar(imageBlob) {
        if (!activeUserId) {
            throw new Error("Sign in again before changing your profile picture.");
        }
        if (!(imageBlob instanceof Blob) || imageBlob.type !== "image/jpeg" || imageBlob.size > 2 * 1024 * 1024) {
            throw new Error("The cropped picture must be a JPEG smaller than 2 MB.");
        }
        const db = ensureConfigured();
        const path = `avatars/${activeUserId}/${createAvatarId()}.jpg`;
        const { error: uploadError } = await db.storage
            .from("student-avatars")
            .upload(path, imageBlob, {
                cacheControl: "3600",
                contentType: "image/jpeg",
                upsert: false
            });
        if (uploadError) {
            throw new Error(`Could not upload your profile picture: ${uploadError.message}`);
        }
        let profile;
        try {
            profile = await persistAvatarPath(path);
        } catch (error) {
            if (activeAvatarPath !== path) {
                const { error: cleanupError } = await db.storage
                    .from("student-avatars")
                    .remove([path]);
                if (cleanupError) {
                    console.error("Could not remove an unlinked profile picture.", cleanupError);
                }
            }
            throw error;
        }
        try {
            const urls = await signProfileAvatarPaths([path]);
            return { ...profile, avatar_url: urls[path] || null };
        } catch (error) {
            console.error("The profile picture was saved but its preview could not be loaded.", error);
            return { ...profile, avatar_url: null, previewError: error.message };
        }
    }

    async function refreshProgress() {
        if (!activeUserId) {
            return null;
        }
        const { data, error } = await ensureConfigured()
            .from("student_progress")
            .select("total_xp, daily_xp, daily_date, completed_topics, activity_dates, learning_progress, game_xp_multiplier")
            .eq("user_id", activeUserId)
            .single();
        if (error || !data) {
            throw new Error(error?.message || "Could not refresh your learning progress.");
        }
        return data;
    }

    async function getScreenTime() {
        if (!activeUserId) {
            return null;
        }
        const { data, error } = await ensureConfigured()
            .from("student_screen_time")
            .select("total_seconds, updated_at")
            .eq("user_id", activeUserId)
            .single();
        if (error || !data) {
            return { total_seconds: 0, updated_at: null };
        }
        return { total_seconds: data.total_seconds || 0, updated_at: data.updated_at };
    }

    async function saveScreenTime(seconds) {
        if (!activeUserId) {
            throw new Error("Sign in again before saving screen time.");
        }
        if (typeof seconds !== "number" || seconds < 0) {
            throw new Error("Invalid screen time duration.");
        }
        return callFunction("learning", { action: "save_screen_time", seconds });
    }

    async function adminRequest(body) {
        return callFunction("admin", body);
    }

    async function getVisibleNotices() {
        if (!activeUserId) {
            throw new Error("Sign in again before loading the notice board.");
        }
        const { data, error } = await ensureConfigured()
            .from("notices")
            .select("id, title, content, audience, created_at, expires_at")
            .order("created_at", { ascending: false });
        if (error) {
            throw new Error(`Could not load the notice board: ${error.message}`);
        }
        return data || [];
    }

    async function adminListNotices() {
        const { data, error } = await ensureConfigured()
            .from("notices")
            .select("id, title, content, audience, is_active, created_by, created_at, expires_at")
            .order("created_at", { ascending: false });
        if (error) {
            throw new Error(`Could not load notices: ${error.message}`);
        }
        return data || [];
    }

    async function adminSaveNotice(noticeId, notice) {
        if (!activeUserId) {
            throw new Error("Sign in again before managing notices.");
        }
        const values = {
            title: notice.title.trim(),
            content: notice.content.trim(),
            audience: notice.audience,
            is_active: notice.isActive,
            expires_at: notice.expiresAt
        };
        if (noticeId) {
            const { data, error } = await ensureConfigured()
                .from("notices")
                .update(values)
                .eq("id", noticeId)
                .select("id")
                .maybeSingle();
            if (error) {
                throw new Error(`Could not update the notice: ${error.message}`);
            }
            if (!data) {
                throw new Error("The notice was not found or cannot be edited.");
            }
            return { success: true };
        }

        const { data, error } = await ensureConfigured()
            .from("notices")
            .insert({ ...values, created_by: activeUserId })
            .select("id, title, content, audience, is_active, created_by, created_at, expires_at")
            .single();
        if (error || !data) {
            throw new Error(`Could not create the notice: ${error?.message || "No notice was returned."}`);
        }
        return { success: true, notice: data };
    }

    async function adminDeleteNotice(noticeId) {
        const { data, error } = await ensureConfigured()
            .from("notices")
            .delete()
            .eq("id", noticeId)
            .select("id")
            .maybeSingle();
        if (error) {
            throw new Error(`Could not delete the notice: ${error.message}`);
        }
        if (!data) {
            throw new Error("The notice was not found or cannot be deleted.");
        }
        return { success: true };
    }

    async function adminGetScreenTime() {
        return adminRequest({ action: "get_screen_time" });
    }

    async function adminResetScreenTime(userId) {
        return adminRequest({ action: "reset_screen_time", userId });
    }

    async function jeopardyPvpAction(action, payload = {}) {
        return callFunction("jeopardy-pvp", { action, ...payload });
    }

    async function jeopardySoloAction(action, payload = {}) {
        return callFunction("jeopardy-pvp", { action: `solo_${action}`, ...payload });
    }

    async function subscribeJeopardyMatch(matchId, callback, errorCallback = () => {}) {
        const db = ensureConfigured();
        if (jeopardyMatchChannel) {
            await db.removeChannel(jeopardyMatchChannel);
            jeopardyMatchChannel = null;
        }
        jeopardyMatchChannel = db.channel(`jeopardy-match-${matchId}`)
            .on("postgres_changes", {
                event: "*",
                schema: "public",
                table: "jeopardy_pvp_matches",
                filter: `id=eq.${matchId}`
            }, (payload) => callback(payload.new))
            .subscribe((status, error) => {
                if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
                    errorCallback(error?.message || "The live match connection was interrupted.");
                }
            });
        return async () => {
            if (jeopardyMatchChannel) {
                await db.removeChannel(jeopardyMatchChannel);
                jeopardyMatchChannel = null;
            }
        };
    }

    async function subscribeLeaderboard(callback, errorCallback = () => {}) {
        onLeaderboardChange = callback;
        onLeaderboardError = errorCallback;
        const db = ensureConfigured();
        const { data, error } = await db
            .from("leaderboard_scores")
            .select("user_id, display_name, total_xp, avatar_path")
            .order("total_xp", { ascending: false })
            .order("display_name", { ascending: true });
        if (error) {
            throw new Error(`Could not load the class leaderboard: ${error.message}`);
        }
        if (leaderboardChannel) {
            await db.removeChannel(leaderboardChannel);
        }
        if (leaderboardRefreshTimer !== null) {
            window.clearInterval(leaderboardRefreshTimer);
        }
        leaderboardChannel = db.channel("stemchem-leaderboard")
            .on("postgres_changes", { event: "*", schema: "public", table: "leaderboard_scores" }, () => {
                refreshLeaderboard();
            })
            .subscribe();
        leaderboardRefreshTimer = window.setInterval(refreshLeaderboard, 45 * 60 * 1000);
        onLeaderboardChange(await addLeaderboardAvatarUrls(data || []));
    }

    async function addLeaderboardAvatarUrls(students) {
        let urls = {};
        try {
            urls = await signProfileAvatarPaths(students.map((student) => student.avatar_path));
        } catch (error) {
            console.error("Could not create leaderboard profile picture links.", error);
        }
        return students.map((student) => ({
            ...student,
            avatar_url: urls[student.avatar_path] || null,
            avatar_load_failed: Boolean(student.avatar_path?.startsWith("avatars/") && !urls[student.avatar_path])
        }));
    }

    async function refreshLeaderboard() {
        try {
            const { data, error } = await ensureConfigured()
                .from("leaderboard_scores")
                .select("user_id, display_name, total_xp, avatar_path")
                .order("total_xp", { ascending: false })
                .order("display_name", { ascending: true });
            if (error) {
                throw error;
            }
            onLeaderboardChange(await addLeaderboardAvatarUrls(data || []));
        } catch (error) {
            console.error("Could not refresh the class leaderboard.", error);
            onLeaderboardError("The live leaderboard could not refresh. Try opening the page again.");
        }
    }

    window.chemSecureApp = {
        start,
        signIn,
        signOut,
        startQuiz,
        submitAnswer,
        startSpecializedQuiz,
        submitSpecializedAnswer,
        updateLearning,
        updatePassword,
        updateDisplayName,
        refreshProgress,
        getScreenTime,
        saveScreenTime,
        startScreenTimeTracking,
        adminRequest,
        getVisibleNotices,
        adminListNotices,
        adminSaveNotice,
        adminDeleteNotice,
        adminGetScreenTime,
        adminResetScreenTime,
        adjustStudentXp: (userId, amount) => adminRequest({ action: "adjust_xp", userId, amount }),
        profileAvatarUrls,
        setProfileAvatar,
        uploadProfileAvatar,
        jeopardyPvpAction,
        jeopardySoloAction,
        subscribeJeopardyMatch,
        subscribeLeaderboard,
        isConfigured: () => configured
    };
})();
