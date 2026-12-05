const sectionNames = ["Conceptual Knowledge", "Conceptual Understanding", "Problem-Solving Skills"];
const loadingCard = document.getElementById("loadingCard");
const errorCard = document.getElementById("errorCard");
const quizCard = document.getElementById("quizCard");
const resultsCard = document.getElementById("resultsCard");
const reviewCard = document.getElementById("reviewCard");
const questionText = document.getElementById("questionText");
const answerList = document.getElementById("answerList");
const feedback = document.getElementById("feedback");
const nextButton = document.getElementById("nextButton");

let questions = [];
let selectedAnswers = [];
let answerResults = [];
let sessionId = null;
let currentIndex = 0;
let answerPending = false;
let pendingOption = null;
let authReadyPromise = null;

async function ensureSignedIn() {
    if (!authReadyPromise) {
        let profile = null;
        let authError = null;
        authReadyPromise = window.chemSecureApp.start(
            (authenticatedProfile) => { profile = authenticatedProfile; },
            () => { profile = null; },
            (message) => { authError = message; }
        ).then(() => {
            if (!profile) {
                throw new Error(authError || "Sign in to STEMCHEM before starting this quiz.");
            }
            window.chemSecureApp.startScreenTimeTracking();
        }).catch((error) => {
            authReadyPromise = null;
            throw error;
        });
    }
    await authReadyPromise;
}

function getScore() {
    return answerResults.filter((result) => result?.correct).length;
}

function getSectionPosition(section) {
    const sectionTotal = questions.filter((question) => question.section === section).length;
    const sectionNumber = questions
        .slice(0, currentIndex + 1)
        .filter((question) => question.section === section)
        .length;
    return { sectionNumber, sectionTotal };
}

function renderQuestion() {
    const question = questions[currentIndex];
    const result = answerResults[currentIndex];
    const sectionNumber = sectionNames.indexOf(question.section);
    const sectionPosition = getSectionPosition(question.section);
    document.getElementById("sectionLabel").textContent = question.section.toUpperCase();
    document.getElementById("questionCount").textContent = `${currentIndex + 1} / ${questions.length}`;
    document.getElementById("progressTrack").setAttribute("aria-valuenow", String(currentIndex));
    document.getElementById("progressBar").style.width = `${(currentIndex / questions.length) * 100}%`;
    document.getElementById("sectionProgress").textContent =
        `Section ${String.fromCharCode(65 + sectionNumber)} · ${sectionPosition.sectionNumber} of ${sectionPosition.sectionTotal}`;
    document.getElementById("scoreLabel").textContent = `${getScore()} correct`;
    questionText.textContent = question.prompt;
    answerList.replaceChildren();
    feedback.hidden = true;
    feedback.className = "feedback";
    nextButton.disabled = !result;
    nextButton.textContent = currentIndex === questions.length - 1 ? "Finish quiz" : "Next question →";
    nextButton.hidden = currentIndex === questions.length - 1;

    question.options.forEach((option, optionIndex) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "answer";
        button.disabled = Boolean(result) || answerPending;
        const letter = document.createElement("span");
        letter.className = "answer-letter";
        letter.textContent = String.fromCharCode(65 + optionIndex);
        const text = document.createElement("span");
        text.textContent = option;
        button.append(letter, text);
        if (result && optionIndex === result.correctAnswerIndex) button.classList.add("is-correct");
        if (result && selectedAnswers[currentIndex] === optionIndex && !result.correct) {
            button.classList.add("is-incorrect");
        }
        button.setAttribute("aria-pressed", String(selectedAnswers[currentIndex] === optionIndex));
        button.addEventListener("click", () => submitAnswer(optionIndex));
        answerList.append(button);
    });

    if (result) {
        feedback.hidden = false;
        feedback.classList.add(result.correct ? "correct" : "incorrect");
        feedback.textContent = result.correct
            ? `Correct! ${result.explanation}`
            : `Not quite. The correct answer is ${String.fromCharCode(65 + result.correctAnswerIndex)}. ${result.correctAnswer}. Why your choice is incorrect: ${result.explanation}`;
        nextButton.disabled = false;
    }
}

async function submitAnswer(selectedOption) {
    if (answerResults[currentIndex] || answerPending ||
        (pendingOption !== null && selectedOption !== pendingOption)) return;
    pendingOption = selectedOption;
    answerPending = true;
    nextButton.disabled = true;
    feedback.hidden = false;
    feedback.className = "feedback";
    feedback.textContent = "Checking your answer and saving your progress…";
    answerList.querySelectorAll(".answer").forEach((button) => {
        button.disabled = true;
    });

    try {
        const result = await window.chemSecureApp.submitSpecializedAnswer(
            sessionId,
            questions[currentIndex].id,
            selectedOption
        );
        if (currentIndex === questions.length - 1 && !result.complete) {
            throw new Error("The server saved your final answer but did not finalize the quiz. Retry this same answer or contact the researcher.");
        }
        if (result.complete &&
            (!Number.isInteger(result.awardedXp) ||
                !Number.isFinite(result.progress?.total_xp))) {
            throw new Error("The server did not confirm the final XP result. Retry this same answer to check it again.");
        }
        selectedAnswers[currentIndex] = selectedOption;
        answerResults[currentIndex] = result;
        answerPending = false;
        pendingOption = null;
        if (result.complete) {
            showResults(result);
            return;
        }
        renderQuestion();
    } catch (error) {
        answerPending = false;
        feedback.className = "feedback error";
        feedback.textContent = `${error.message} Your answer was not confirmed. Retry the same choice to safely check it again.`;
        answerList.querySelectorAll(".answer").forEach((button, index) => {
            button.disabled = index !== pendingOption;
        });
    }
}

function showResults(finalResult) {
    quizCard.hidden = true;
    reviewCard.hidden = true;
    resultsCard.hidden = false;
    document.getElementById("resultScore").textContent =
        `${finalResult.score} / ${finalResult.total}`;
    document.getElementById("resultMessage").textContent = finalResult.score >= 24
        ? "Excellent work — you have a strong grasp of these chemistry concepts."
        : finalResult.score >= 18
            ? "Good effort. Review the questions you missed and keep building your chemistry skills."
            : "Keep practicing. The answer review can help you spot topics to revisit.";
    document.getElementById("resultXp").textContent =
        `You earned ${finalResult.awardedXp} XP · 1.5× Specialized Quiz bonus`;
    document.getElementById("resultTotalXp").textContent =
        `Your STEMCHEM total is now ${finalResult.progress.total_xp} XP.`;

    const sectionContainer = document.getElementById("sectionResults");
    sectionContainer.replaceChildren();
    sectionNames.forEach((section) => {
        const sectionQuestions = questions
            .map((question, index) => ({ question, result: answerResults[index] }))
            .filter((entry) => entry.question.section === section);
        const sectionScore = sectionQuestions.filter((entry) => entry.result.correct).length;
        const card = document.createElement("div");
        card.className = "section-result";
        const title = document.createElement("strong");
        title.textContent = section;
        const result = document.createElement("span");
        result.textContent = `${sectionScore} / ${sectionQuestions.length} correct`;
        card.append(title, result);
        sectionContainer.append(card);
    });
}

function showReview() {
    const list = document.getElementById("reviewList");
    list.replaceChildren();
    questions.forEach((question, index) => {
        const result = answerResults[index];
        const item = document.createElement("li");
        const prompt = document.createElement("strong");
        prompt.textContent = `${index + 1}. ${question.prompt}`;
        const selected = document.createElement("span");
        selected.textContent =
            `Your answer: ${String.fromCharCode(65 + selectedAnswers[index])}. ${question.options[selectedAnswers[index]]}`;
        const answer = document.createElement("span");
        answer.textContent =
            `Correct answer: ${String.fromCharCode(65 + result.correctAnswerIndex)}. ${result.correctAnswer}`;
        const explanation = document.createElement("span");
        explanation.textContent = `Explanation: ${result.explanation}`;
        const status = document.createElement("span");
        status.className = `review-status ${result.correct ? "correct" : "incorrect"}`;
        status.textContent = result.correct ? "Correct" : "Review this answer";
        item.append(prompt, selected, answer, explanation, status);
        list.append(item);
    });
    reviewCard.hidden = false;
    reviewCard.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function startGame() {
    loadingCard.hidden = false;
    errorCard.hidden = true;
    quizCard.hidden = true;
    resultsCard.hidden = true;
    reviewCard.hidden = true;
    try {
        await ensureSignedIn();
        const result = await window.chemSecureApp.startSpecializedQuiz();
        if (!Array.isArray(result.questions) || result.questions.length !== 30 ||
            result.questions.some((question) =>
                typeof question.id !== "string" ||
                typeof question.prompt !== "string" ||
                !Array.isArray(question.options) ||
                question.options.length !== 4
            )) {
            throw new Error("The Specialized Quiz question set is incomplete. Please try again later.");
        }
        sessionId = result.sessionId;
        questions = result.questions;
        selectedAnswers = Array(questions.length).fill(null);
        answerResults = Array(questions.length).fill(null);
        currentIndex = 0;
        answerPending = false;
        pendingOption = null;
        loadingCard.hidden = true;
        quizCard.hidden = false;
        renderQuestion();
    } catch (error) {
        loadingCard.hidden = true;
        errorCard.hidden = false;
        document.getElementById("errorTitle").textContent = error.message.includes("Sign in")
            ? "Sign in to play"
            : "Could not start the quiz";
        document.getElementById("errorMessage").textContent = error.message.includes("Sign in")
            ? "Sign in to STEMCHEM first so this game can verify your answers and award XP."
            : error.message;
    }
}

nextButton.addEventListener("click", () => {
    if (!answerResults[currentIndex]) return;
    if (currentIndex === questions.length - 1) return;
    currentIndex += 1;
    renderQuestion();
    questionText.focus();
});

document.getElementById("reviewButton").addEventListener("click", showReview);
document.getElementById("backToResultsButton").addEventListener("click", () => {
    reviewCard.hidden = true;
    resultsCard.scrollIntoView({ behavior: "smooth", block: "start" });
});
document.getElementById("restartButton").addEventListener("click", startGame);

startGame();
