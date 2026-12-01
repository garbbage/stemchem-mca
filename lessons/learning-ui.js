(function () {
    const lessons = window.CHEM_LESSONS;
    const stages = [
        { title: "Introduction", detail: "See the big idea and learning goals." },
        { title: "Basic Knowledge", detail: "Recall the core chemistry concepts." },
        { title: "Understanding", detail: "Connect ideas and explain why they matter." },
        { title: "Application", detail: "Use the ideas in a worked example and new situation." },
        { title: "Mastery Check", detail: "Bring the topic together in a short assessment." }
    ];
    let activeLesson = null;
    let activeStage = 0;
    let expandedTopicSlug = null;
    let progress = {};
    let completedTopicNames = [];
    let integration = null;
    let challengeAnswers = {};
    let requestQueue = Promise.resolve();
    let completingLesson = false;
    const diagrams = {
        measurements: {
            caption: "A measured result communicates value, unit, and resolution.",
            nodes: ["Measured value 12.34 g", "reported resolution ± 0.01 g"],
            connectors: ["with"]
        },
        "atomic-structure": {
            caption: "The nucleus sets element identity; electron count sets ion charge.",
            nodes: ["Nucleus · p⁺ + n⁰", "Electron cloud · e⁻", "Neutral: p⁺ = e⁻"],
            connectors: ["surrounded by", "if"]
        },
        "periodic-table": {
            caption: "Position helps predict valence patterns and broad property trends.",
            nodes: ["Across → radius tends to decrease", "Group ↓ similar chemistry", "Down → radius tends to increase"],
            connectors: ["·", "·"]
        },
        "chemical-bonding": {
            caption: "Electron transfer forms ions; their electrostatic attraction forms an ionic lattice.",
            nodes: ["Na atom", "e⁻ transfer", "Na⁺  ···  Cl⁻"],
            connectors: ["", "attraction"]
        },
        "intermolecular-forces": {
            caption: "Covalent bonds hold each molecule together; IMFs attract neighboring molecules.",
            nodes: ["H—O—H", "··· attraction ···", "H—O—H"],
            connectors: ["", ""]
        },
        "states-of-matter": {
            caption: "Particle spacing and mobility differ among common states.",
            nodes: ["SOLID · fixed positions", "LIQUID · close, mobile", "GAS · far apart"],
            connectors: ["|", "|"]
        },
        "chemical-equations": {
            caption: "Balanced coefficients preserve atom counts on both sides.",
            nodes: ["2H₂ + O₂", "2H₂O"],
            connectors: ["→"]
        },
        "chemical-reactions": {
            caption: "A reaction rearranges atoms into new combinations.",
            nodes: ["Reactants", "bonds reorganize", "Products"],
            connectors: ["→", "→"]
        },
        "gas-laws": {
            caption: "At constant temperature, compressing a fixed amount of gas raises pressure.",
            nodes: ["Larger V · lower P", "P₁V₁ = P₂V₂", "Smaller V · higher P"],
            connectors: ["Boyle’s law", "compression"]
        },
        solutions: {
            caption: "Molarity relates dissolved amount to total solution volume.",
            nodes: ["n solute (mol)", "V solution (L)", "M (mol·L⁻¹)"],
            connectors: ["÷", "="]
        },
        "acids-and-bases": {
            caption: "On the pH scale, each unit represents a tenfold concentration change.",
            nodes: ["More H₃O⁺", "lower pH", "less H₃O⁺"],
            connectors: ["means", "means"]
        },
        thermochemistry: {
            caption: "Heat flows between a defined system and its surroundings.",
            nodes: ["System", "q transfer", "Surroundings"],
            connectors: ["exchanges", "with"]
        }
    };

    function listAt(path, source = progress) {
        return path.reduce((value, key) => value && value[key], source) || [];
    }

    function completedStages(lesson = activeLesson) {
        return lesson ? listAt(["completed_stages", lesson.slug]).map(Number) : [];
    }

    function completedLessons() {
        return listAt(["completed_lessons"]);
    }

    function challengeFor(lesson) {
        return listAt(["challenges", lesson.slug]);
    }

    function make(tag, className, text) {
        const element = document.createElement(tag);
        if (className) {
            element.className = className;
        }
        if (text !== undefined) {
            element.textContent = text;
        }
        return element;
    }

    function configure(options) {
        integration = options;
    }

    function sendRequest(action, payload) {
        const request = requestQueue.then(() => integration.request(action, payload));
        requestQueue = request.catch(() => {});
        return request;
    }

    function setProgress(value, topics = completedTopicNames) {
        progress = value && typeof value === "object" ? value : {};
        completedTopicNames = Array.isArray(topics) ? topics : [];
        const hasSavedStageState = Boolean(
            progress.completed_stages && typeof progress.completed_stages === "object"
        );
        const savedStages = hasSavedStageState
            ? progress.completed_stages
            : {};
        progress.completed_stages = {};
        lessons.forEach((lesson) => {
            const stageSet = new Set(
                (Array.isArray(savedStages[lesson.slug]) ? savedStages[lesson.slug] : [])
                    .map(Number)
                    .filter((index) => Number.isInteger(index) && index >= 0 && index < stages.length)
            );
            const oldSections = new Set(
                listAt(["completed_sections", lesson.slug]).map(Number)
            );
            if (!hasSavedStageState && oldSections.size) {
                stageSet.add(0);
                oldSections.forEach((sectionIndex) => {
                    if (Number.isInteger(sectionIndex) && sectionIndex >= 0 && sectionIndex < lesson.sections.length) {
                        stageSet.add(sectionIndex + 1);
                    }
                });
            }
            if (completedLessons().includes(lesson.slug)) {
                [0, 1, 2, 3].forEach((index) => stageSet.add(index));
            }
            const result = challengeFor(lesson);
            if (result?.passed) {
                [0, 1, 2, 3, 4].forEach((index) => stageSet.add(index));
            }
            progress.completed_stages[lesson.slug] = [...stageSet].sort((a, b) => a - b);
        });
        renderCurriculum();
        if (activeLesson) {
            updateLessonProgress();
        }
    }

    function topicIsUnlocked(lesson) {
        const index = lessons.indexOf(lesson);
        return progress.all_lessons_unlocked === true || index === 0 || lessons
            .slice(0, index)
            .every((previous) => completedTopicNames.includes(previous.topic));
    }

    function stageIsAvailable(lesson, index) {
        const done = new Set(completedStages(lesson));
        if (!topicIsUnlocked(lesson)) {
            return false;
        }
        if (done.has(index)) {
            return true;
        }
        if (index > 0 && !done.has(index - 1)) {
            return false;
        }
        return index !== 4 || completedLessons().includes(lesson.slug);
    }

    function stageStatus(lesson, index, done = new Set(completedStages(lesson))) {
        if (index === 4 && challengeFor(lesson)?.mastered) {
            return "mastered";
        }
        if (done.has(index)) {
            return "completed";
        }
        return stageIsAvailable(lesson, index) ? "available" : "locked";
    }

    function renderCurriculum() {
        const list = document.getElementById("curriculumList");
        if (!list) {
            return;
        }
        list.replaceChildren();
        if (!expandedTopicSlug) {
            expandedTopicSlug = (lessons.find((lesson) => topicIsUnlocked(lesson) &&
                !completedTopicNames.includes(lesson.topic)) || lessons[0]).slug;
        }
        const progressLabel = document.getElementById("curriculumProgressLabel");
        const progressBar = document.getElementById("curriculumProgressBar");
        if (progressLabel && progressBar) {
            const completedCount = lessons.filter((lesson) =>
                completedLessons().includes(lesson.slug)
            ).length;
            progressLabel.textContent = `${completedCount} of ${lessons.length} lessons complete`;
            progressBar.style.width = `${Math.round(completedCount / lessons.length * 100)}%`;
            progressBar.parentElement.setAttribute("aria-valuenow", String(completedCount));
        }

        lessons.forEach((lesson, index) => {
            const isUnlocked = topicIsUnlocked(lesson);
            const challenge = challengeFor(lesson);
            const done = new Set(completedStages(lesson));
            const isMastered = Boolean(challenge?.mastered);
            const isComplete = completedTopicNames.includes(lesson.topic);
            const isExpanded = expandedTopicSlug === lesson.slug;
            const article = make("article", `curriculum-unit${isUnlocked ? " unit-unlocked" : " unit-locked"}${isComplete ? " unit-completed" : ""}${isMastered ? " unit-mastered" : ""}${isExpanded ? " unit-expanded" : ""}`);
            const number = make("div", "curriculum-number", String(index + 1).padStart(2, "0"));
            const icon = make("div", "curriculum-icon", lesson.icon);
            icon.setAttribute("aria-hidden", "true");
            const copy = make("div", "curriculum-copy");
            const label = make("span", "unit-label", !isUnlocked ? "LOCKED" : isMastered ? "TOPIC MASTERED" : isComplete ? "TOPIC COMPLETE" : done.size ? "IN PROGRESS" : "READY TO START");
            const title = make("h3", "", lesson.topic === "IMF" ? "Intermolecular Forces" : lesson.topic);
            const description = make("p", "", lesson.description);
            copy.append(label, title, description);
            const toggle = make("button", "curriculum-unit-toggle");
            toggle.type = "button";
            toggle.setAttribute("aria-expanded", String(isExpanded));
            toggle.setAttribute("aria-label", `${isExpanded ? "Hide" : "Show"} ${lesson.topic} stages`);
            toggle.addEventListener("click", () => {
                expandedTopicSlug = isExpanded ? null : lesson.slug;
                renderCurriculum();
            });
            toggle.append(number, icon, copy, make("span", "curriculum-expand-icon", isExpanded ? "−" : "+"));

            const stageCount = done.size;
            const progress = make("div", "topic-progress");
            progress.setAttribute("role", "progressbar");
            progress.setAttribute("aria-label", `${lesson.topic} stage progress`);
            progress.setAttribute("aria-valuemin", "0");
            progress.setAttribute("aria-valuemax", String(stages.length));
            progress.setAttribute("aria-valuenow", String(stageCount));
            const progressTrack = make("span", "topic-progress-track");
            const progressFill = make("span", "topic-progress-fill");
            progressFill.style.width = `${Math.round(stageCount / stages.length * 100)}%`;
            progressTrack.append(progressFill);
            progress.append(progressTrack, make("span", "topic-progress-label", `${stageCount} of ${stages.length} stages`));
            article.append(toggle, progress);

            if (isExpanded) {
                const path = make("ol", "stage-path");
                path.setAttribute("aria-label", `${lesson.topic} learning stages`);
                stages.forEach((stage, stageIndex) => {
                    const status = stageStatus(lesson, stageIndex, done);
                    const item = make("li", `stage-path-item stage-${status}`);
                    const node = make("button", "stage-node", "");
                    node.type = "button";
                    node.disabled = !stageIsAvailable(lesson, stageIndex);
                    node.setAttribute("aria-label", `${stage.title}: ${status}. ${stage.detail}`);
                    node.addEventListener("click", () =>
                        integration.navigate(`lesson/${lesson.slug}/${stageIndex}`)
                    );
                    const marker = make("span", "stage-node-marker",
                        status === "mastered" ? "★" :
                        status === "completed" ? "✓" :
                        status === "locked" ? "🔒" : String(stageIndex + 1)
                    );
                    const stageCopy = make("span", "stage-node-copy");
                    stageCopy.append(make("strong", "", stage.title), make("small", "", stage.detail));
                    const stageState = make("span", "stage-node-state",
                        status === "mastered" ? "Mastered" :
                        status === "completed" ? "Completed · Review" :
                        status === "available" ? "Available" : "Locked"
                    );
                    node.append(marker, stageCopy, stageState);
                    item.append(node);
                    path.append(item);
                });
                article.append(path);
            }
            list.append(article);
        });
    }

    function renderSectionNavigation() {
        const nav = document.getElementById("lessonSectionNav");
        nav.replaceChildren();
        stages.forEach((stage, index) => {
            const status = stageStatus(activeLesson, index);
            const button = make("button", `lesson-section-link stage-link stage-${status}`, "");
            button.type = "button";
            button.disabled = !stageIsAvailable(activeLesson, index);
            button.setAttribute("aria-current", index === activeStage ? "step" : "false");
            if (status === "completed" || status === "mastered") {
                button.classList.add("section-done");
            }
            const marker = make("span", "lesson-section-marker",
                status === "mastered" ? "★" :
                status === "completed" ? "✓" :
                status === "locked" ? "🔒" : String(index + 1)
            );
            const copy = make("span", "lesson-stage-copy");
            copy.append(make("strong", "", stage.title), make("small", "", status === "completed" ? "Review" : status));
            button.append(marker, copy);
            button.addEventListener("click", () => goToStage(index));
            nav.append(button);
        });
    }

    function addParagraphs(container, paragraphs) {
        paragraphs.forEach((text) => container.append(make("p", "", text)));
    }

    function shuffle(values) {
        const result = values.slice();
        for (let index = result.length - 1; index > 0; index -= 1) {
            const swap = Math.floor(Math.random() * (index + 1));
            [result[index], result[swap]] = [result[swap], result[index]];
        }
        return result;
    }

    function createAnswerList(item, onChoose) {
        const list = make("div", "lesson-answer-list");
        shuffle(item.choices).forEach((choice) => {
            const button = make("button", "lesson-answer-option", choice.label);
            button.type = "button";
            button.dataset.answer = choice.value;
            button.addEventListener("click", () => onChoose(button, choice));
            list.append(button);
        });
        return list;
    }

    function renderInteractiveQuestion(container, item, kind, sectionIndex) {
        const wrapper = make("section", `lesson-interaction lesson-${kind}`);
        const heading = make("h3", "", kind === "check" ? "Knowledge check" : "Application practice");
        const prompt = make("p", "lesson-question", item.prompt);
        const feedback = make("p", "lesson-feedback", "");
        feedback.setAttribute("aria-live", "polite");
        wrapper.append(heading, prompt);
        const keyIdea = activeLesson.sections[sectionIndex].principle;
        let incorrectAttempts = 0;

        if (kind === "practice") {
            const hintButton = make("button", "secondary-button lesson-hint-button", "Show hint");
            hintButton.type = "button";
            const hint = make("p", "lesson-hint", item.hint || "Review the key idea in this section.");
            hint.hidden = true;
            hintButton.addEventListener("click", () => {
                hint.hidden = !hint.hidden;
                hintButton.textContent = hint.hidden ? "Show hint" : "Hide hint";
            });
            wrapper.append(hintButton, hint);
        }

        let savingAnswer = false;
        let answerSaved = false;
        const answers = createAnswerList(item, async (button, choice) => {
            if (savingAnswer || answerSaved || button.dataset.failed === "true") {
                return;
            }
            const buttons = Array.from(answers.querySelectorAll("button"));
            const isCorrect = choice.value === item.answer;
            if (!isCorrect) {
                incorrectAttempts += 1;
                button.dataset.failed = "true";
                button.setAttribute("aria-disabled", "true");
                button.classList.add("is-incorrect");
                feedback.textContent = incorrectAttempts > 1
                    ? `Not quite. ${item.explanation} Review the key idea: ${keyIdea}`
                    : `Not quite. ${item.explanation} Try another option.`;
                feedback.classList.remove("is-correct");
                feedback.classList.add("is-incorrect");
                return;
            }

            if (kind === "check") {
                savingAnswer = true;
                button.classList.add("is-correct");
                feedback.textContent = `Correct. ${item.explanation} Saving your progress…`;
                feedback.classList.add("is-correct");
                feedback.classList.remove("is-incorrect");
                const result = await save("section", {
                    topic: activeLesson.slug,
                    sectionIndex,
                    stageIndex: sectionIndex + 1,
                    answer: choice.value
                });
                savingAnswer = false;
                if (!result || !result.correct) {
                    button.classList.remove("is-correct");
                    feedback.classList.remove("is-correct");
                    feedback.classList.add("is-incorrect");
                    feedback.textContent = `Your answer could not be saved. Try again when the connection is available. ${item.explanation}`;
                    return;
                }
                answerSaved = true;
                buttons.forEach((option) => option.setAttribute("aria-disabled", "true"));
                feedback.textContent = `Correct. ${item.explanation}`;
            } else if (isCorrect) {
                feedback.textContent = `Correct. ${item.explanation}`;
                feedback.classList.add("is-correct");
                feedback.classList.remove("is-incorrect");
                buttons.forEach((option) => {
                    option.disabled = true;
                    if (option.dataset.answer === item.answer) {
                        option.classList.add("is-correct");
                    }
                });
                try {
                    const result = await sendRequest("practice", {
                        topic: activeLesson.slug,
                        sectionIndex,
                        stageIndex: sectionIndex + 1,
                        answer: choice.value
                    });
                    if (result.progress) {
                        integration.onProgress(result.progress);
                    }
                    if (!result.correct) {
                        buttons.forEach((option) => {
                            option.disabled = false;
                            option.classList.remove("is-correct");
                        });
                        feedback.textContent = `Your answer could not be verified by the learning service. ${item.explanation}`;
                        feedback.classList.add("is-incorrect");
                    } else {
                        feedback.textContent += " Practice complete.";
                    }
                } catch (error) {
                    buttons.forEach((option) => {
                        option.disabled = false;
                        option.classList.remove("is-correct");
                    });
                    feedback.textContent += ` ${error.message}`;
                }
            }
        });
        wrapper.append(answers, feedback);
        container.append(wrapper);
    }

    async function save(action, payload) {
        try {
            const result = await sendRequest(action, payload);
            if (result.progress) {
                integration.onProgress(result.progress);
            }
            return result;
        } catch (error) {
            integration.onToast(error.message);
            return null;
        }
    }

    function renderExample(example) {
        const article = make("section", "lesson-example");
        article.append(make("h3", "", "Worked example"), make("p", "", example.prompt));
        const steps = document.createElement("ol");
        example.steps.forEach((step) => steps.append(make("li", "", step)));
        article.append(steps, make("p", "lesson-example-answer", `Answer: ${example.answer}`));
        return article;
    }

    function renderDiagram(lesson) {
        const diagram = diagrams[lesson.slug];
        const figure = make("figure", "lesson-visual");
        figure.setAttribute("aria-label", diagram.caption);
        const flow = make("div", "lesson-visual-flow");
        diagram.nodes.forEach((label, index) => {
            const node = make("span", "lesson-visual-node", label);
            flow.append(node);
            if (index < diagram.nodes.length - 1) {
                flow.append(make("span", "lesson-visual-arrow", diagram.connectors[index]));
            }
        });
        figure.append(flow, make("figcaption", "", diagram.caption));
        return figure;
    }

    function renderChallenge(container) {
        const challenge = make("section", "lesson-challenge");
        challenge.setAttribute("aria-labelledby", "lessonChallengeTitle");
        const title = make("h2", "", "Lesson challenge");
        title.id = "lessonChallengeTitle";
        challenge.append(
            make("p", "eyebrow", "FINAL CHECK"),
            title,
            make("p", "lesson-challenge-intro", "Bring the ideas together. You need at least 2 of 3 correct to complete this topic; 3 of 3 earns mastery.")
        );
        const savedResult = challengeFor(activeLesson);
        if (savedResult && savedResult.score !== undefined) {
            challenge.append(make("p", "lesson-challenge-result", `Best score: ${savedResult.score} of ${savedResult.total}. ${savedResult.mastered ? "Topic mastered." : savedResult.passed ? "Topic completed." : "Try again to improve your understanding."}`));
        }

        const questions = shuffle(activeLesson.challenge.map((item, sourceIndex) => ({ item, sourceIndex })));
        const questionViews = [];
        questions.forEach(({ item, sourceIndex }, index) => {
            const fieldset = make("fieldset", "lesson-challenge-question");
            const legend = make("legend", "", `${index + 1}. ${item.prompt}`);
            fieldset.append(legend);
            const answerFeedback = make("p", "lesson-feedback", "");
            answerFeedback.setAttribute("aria-live", "polite");
            const answers = createAnswerList(item, (button, choice) => {
                fieldset.querySelectorAll("button").forEach((option) => {
                    option.classList.remove("is-selected", "is-correct", "is-incorrect");
                    option.setAttribute("aria-pressed", "false");
                });
                button.setAttribute("aria-pressed", "true");
                button.classList.add(choice.value === item.answer ? "is-correct" : "is-incorrect");
                answerFeedback.classList.toggle("is-correct", choice.value === item.answer);
                answerFeedback.classList.toggle("is-incorrect", choice.value !== item.answer);
                answerFeedback.textContent = `${choice.value === item.answer ? "Correct." : "Not quite."} ${item.explanation}`;
                challengeAnswers[`q${sourceIndex + 1}`] = choice.value;
            });
            fieldset.append(answers, answerFeedback);
            questionViews.push({ fieldset, item, sourceIndex });
            challenge.append(fieldset);
        });

        const submit = make("button", "primary-button lesson-challenge-submit", "Check challenge");
        submit.type = "button";
        const retry = make("button", "secondary-button lesson-challenge-submit", "Try with a new question order");
        retry.type = "button";
        retry.hidden = true;
        retry.addEventListener("click", () => {
            challengeAnswers = {};
            container.replaceChildren();
            renderChallenge(container);
        });
        const feedback = make("p", "lesson-challenge-result", "");
        feedback.setAttribute("aria-live", "polite");
        submit.addEventListener("click", async () => {
            const answerIds = activeLesson.challenge.map((_, index) => `q${index + 1}`);
            if (answerIds.some((id) => !challengeAnswers[id])) {
                feedback.textContent = "Answer all three questions before checking your challenge.";
                return;
            }
            submit.disabled = true;
            submit.textContent = "Checking…";
            try {
                const result = await sendRequest("challenge", {
                    topic: activeLesson.slug,
                    answers: challengeAnswers
                });
                const returnedScore = Number(result.score) || 0;
                questionViews.forEach(({ fieldset, item }) => {
                    fieldset.querySelectorAll("button").forEach((button) => {
                        button.disabled = true;
                        if (button.dataset.answer === item.answer) {
                            button.classList.add("is-correct");
                        } else if (button.getAttribute("aria-pressed") === "true") {
                            button.classList.add("is-incorrect");
                        }
                    });
                });
                feedback.textContent = `You scored ${returnedScore} of ${activeLesson.challenge.length}. ${
                    result.mastered ? "Topic mastered." :
                    result.passed ? "Topic complete — the next topic is available. Try again for 3/3 mastery." :
                    "Review the explanations, then try a new question order."
                }`;
                if (result.progress) {
                    integration.onProgress(result.progress);
                }
                submit.hidden = true;
                if (!result.mastered) {
                    retry.textContent = result.passed ? "Try for mastery" : "Try with a new question order";
                    retry.hidden = false;
                }
            } catch (error) {
                feedback.textContent = error.message;
                submit.disabled = false;
                submit.textContent = "Try challenge again";
                return;
            }
        });
        challenge.append(submit, retry, feedback);
        container.append(challenge);
    }

    function renderLesson() {
        if (!activeLesson) {
            return;
        }
        const idx = lessons.indexOf(activeLesson);
        const sectionIndex = activeStage - 1;
        const section = activeLesson.sections[sectionIndex];
        document.getElementById("lessonTopicLabel").textContent =
            `TOPIC ${idx + 1} · STAGE ${activeStage + 1} OF ${stages.length}`;
        document.getElementById("lessonTitle").textContent = activeLesson.topic === "IMF"
            ? "Intermolecular Forces"
            : activeLesson.topic;
        document.getElementById("lessonIntro").textContent = stages[activeStage].detail;

        const reading = document.getElementById("lessonReading");
        reading.replaceChildren();
        if (activeStage === 0) {
            reading.append(
                make("h2", "", `Why study ${activeLesson.topic === "IMF" ? "intermolecular forces" : activeLesson.topic}?`),
                make("p", "", activeLesson.why)
            );
            const objectives = make("section", "lesson-objectives");
            objectives.append(make("h2", "", "Your learning targets"));
            const items = document.createElement("ul");
            activeLesson.objectives.forEach((objective) => items.append(make("li", "", objective)));
            objectives.append(items);
            reading.append(objectives, renderDiagram(activeLesson));
            reading.append(make("aside", "lesson-principle",
                "Each stage builds on the last. Complete its activities to unlock the next node; finished stages stay open for review."
            ));
        } else if (activeStage >= 1 && activeStage <= 3) {
            reading.append(
                make("h2", "", stages[activeStage].title),
                make("h3", "", section.title)
            );
            addParagraphs(reading, section.reading);
            const principle = make("aside", "lesson-principle");
            principle.append(make("strong", "", "Key idea"), make("span", "", section.principle));
            reading.append(principle, renderExample(section.example));
            const activities = shuffle([
                { item: section.check, kind: "check" },
                { item: section.practice, kind: "practice" }
            ]);
            activities.forEach((activity) =>
                renderInteractiveQuestion(reading, activity.item, activity.kind, sectionIndex)
            );
        } else {
            reading.append(make("h2", "", stages[activeStage].title));
            renderChallenge(reading);
        }
        updateLessonProgress();
    }

    function updateLessonProgress() {
        if (!activeLesson) {
            return;
        }
        const done = new Set(completedStages());
        document.getElementById("lessonProgressLabel").textContent = `${done.size} of ${stages.length} stages complete`;
        const progressValue = Math.round(done.size / stages.length * 100);
        document.getElementById("lessonProgressBar").style.width = `${progressValue}%`;
        document.getElementById("lessonProgressTrack").setAttribute("aria-valuenow", String(done.size));
        renderSectionNavigation();
        document.getElementById("previousLessonSection").disabled = activeStage === 0;
        const nextButton = document.getElementById("nextLessonSection");
        const stageComplete = done.has(activeStage);
        if (activeStage === 0) {
            nextButton.textContent = stageComplete ? "Continue to Basic Knowledge →" : "Start Basic Knowledge →";
            nextButton.disabled = false;
        } else if (activeStage === 4) {
            nextButton.textContent = "Return to learning path";
            nextButton.disabled = false;
        } else {
            nextButton.textContent = stageComplete
                ? activeStage === 3 && !completedLessons().includes(activeLesson.slug)
                    ? "Complete lesson & open Mastery Check →"
                    : `Continue to ${stages[activeStage + 1].title} →`
                : "Finish both activities to continue";
            nextButton.disabled = !stageComplete;
        }
        document.getElementById("lessonNavigationStatus").textContent = stageComplete
            ? "Stage complete · revisit any finished node to review."
            : activeStage === 0
                ? "Review the overview, then continue to the first skill."
                : activeStage === 4
                    ? "Aim for at least 2 of 3 to clear the topic; 3 of 3 earns mastery."
                    : "Complete both activities to save this stage and unlock the next one.";
    }

    function goToStage(index) {
        if (!activeLesson || index < 0 || index >= stages.length) {
            return;
        }
        if (!stageIsAvailable(activeLesson, index)) {
            integration.onToast("Complete the previous stage to unlock this node.");
            return;
        }
        integration.navigate(`lesson/${activeLesson.slug}/${index}`);
        document.getElementById("lessonReading").scrollIntoView({
            block: "start",
            behavior: "smooth"
        });
    }

    async function openTopic(slug, requestedStage) {
        activeLesson = lessons.find((lesson) => lesson.slug === slug) || null;
        if (!activeLesson) {
            integration.onToast("That Chemistry lesson could not be found.");
            integration.navigate("lessons");
            return;
        }
        if (!topicIsUnlocked(activeLesson)) {
            integration.onToast("Complete the previous topic challenge to unlock this lesson.");
            integration.navigate("lessons");
            return;
        }
        const done = new Set(completedStages(activeLesson));
        const firstIncomplete = stages.findIndex((_, index) => !done.has(index));
        const fallbackStage = firstIncomplete === -1 ? 4 :
            firstIncomplete === 4 && !completedLessons().includes(activeLesson.slug) ? 3 : firstIncomplete;
        const requested = Number(requestedStage);
        const saved = progress.current_topic === activeLesson.slug
            ? Number(progress.current_stage)
            : NaN;
        activeStage = requestedStage !== undefined && requestedStage !== null &&
            Number.isInteger(requested) && stageIsAvailable(activeLesson, requested)
            ? requested
            : Number.isInteger(saved) && stageIsAvailable(activeLesson, saved)
                ? saved
                : fallbackStage;
        challengeAnswers = {};
        renderLesson();
        await save("position", { topic: activeLesson.slug, stageIndex: activeStage });
    }

    async function next() {
        if (completingLesson) {
            return;
        }
        if (activeStage === 4) {
            integration.navigate("lessons");
            return;
        }
        if (activeStage === 0) {
            const result = await save("complete_stage", {
                topic: activeLesson.slug,
                stageIndex: 0
            });
            if (result?.completed) {
                await goToStage(1);
            }
            return;
        }
        if (!completedStages().includes(activeStage)) {
            return;
        }
        if (activeStage === 3 && !completedLessons().includes(activeLesson.slug)) {
            completingLesson = true;
            const nextButton = document.getElementById("nextLessonSection");
            nextButton.disabled = true;
            nextButton.textContent = "Saving lesson…";
            try {
                const result = await save("complete_lesson", { topic: activeLesson.slug });
                if (!result?.completed) {
                    updateLessonProgress();
                    return;
                }
                if (result.firstCompletion) {
                    if (integration.onLessonComplete) {
                        integration.onLessonComplete();
                    }
                    integration.onToast(
                        `Lesson complete! Game multiplier: ${Number(result.game_xp_multiplier).toFixed(1)}×.`
                    );
                }
            } finally {
                completingLesson = false;
            }
        }
        await goToStage(activeStage + 1);
    }

    function previous() {
        if (activeStage > 0) {
            goToStage(activeStage - 1);
        }
    }

    document.getElementById("lessonBackButton").addEventListener("click", () => integration.navigate("lessons"));
    document.getElementById("previousLessonSection").addEventListener("click", previous);
    document.getElementById("nextLessonSection").addEventListener("click", next);

    window.ChemLearning = {
        configure,
        setProgress,
        renderCurriculum,
        openTopic,
        getLessons: () => lessons,
        getProgress: () => progress
    };
})();
