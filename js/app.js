/* ==========================================================================
   Ôn thi Hạng B - Vanilla JS Exam & Practice Engine
   Zero external libraries • 100% Offline-capable • LocalStorage persistence
   ========================================================================== */
(function () {
  "use strict";

  const STORAGE_KEY = "on_thi_hang_b_state_v1";
  const EXAM_DURATION_SEC = 20 * 60; // 20 minutes
  const PASS_SCORE = 27;
  const EXAM_SIZE = 30;
  const FIXED_EXAM_COUNT = 20;

  const CHAPTER_NAMES = {
    1: "Chương 1 • Quy tắc giao thông",
    2: "Chương 2 • Văn hóa & PCCC",
    3: "Chương 3 • Kỹ thuật lái xe",
    4: "Chương 4 • Cấu tạo & sửa chữa",
    5: "Chương 5 • Biển báo đường bộ",
    6: "Chương 6 • Giải thế sa hình"
  };

  // App state
  let allQuestions = [];
  let questionById = new Map();
  let fixedExams = []; // Array of 20 arrays (each 30 questions, covering all 600 questions)
  let persisted = loadPersistedState();

  let session = {
    mode: "fixed", // "fixed" | "random" | "critical60" | "wrong"
    examNumber: 1,
    title: "Đề số 1",
    questions: [],
    answers: [], // number | null per question index
    currentIndex: 0,
    durationSec: EXAM_DURATION_SEC,
    remainingSec: EXAM_DURATION_SEC,
    startedAt: 0,
    timerId: null,
    instantTip: false,
    graded: null,
    reviewFilter: "all"
  };

  let modalConfirmCallback = null;

  // DOM References
  const views = {
    home: document.getElementById("view-home"),
    exam: document.getElementById("view-exam"),
    result: document.getElementById("view-result")
  };

  const els = {
    homeProgressLabel: document.getElementById("home-progress-label"),
    homeProgressFill: document.getElementById("home-progress-fill"),
    homeOfflineBadge: document.getElementById("home-offline-badge"),
    wrongCountBadge: document.getElementById("wrong-count-badge"),
    btnCritical60: document.getElementById("btn-critical-60"),
    btnWrongList: document.getElementById("btn-wrong-list"),
    examSetCaption: document.getElementById("exam-set-caption"),
    btnShuffleSets: document.getElementById("btn-shuffle-sets"),
    examBentoGrid: document.getElementById("exam-bento-grid"),

    btnExamBack: document.getElementById("btn-exam-back"),
    timerPill: document.getElementById("timer-pill"),
    timerText: document.getElementById("timer-text"),
    btnSubmitExam: document.getElementById("btn-submit-exam"),
    examTitleBadge: document.getElementById("exam-title-badge"),
    answeredProgressText: document.getElementById("answered-progress-text"),
    btnInstantTip: document.getElementById("btn-instant-tip"),
    btnTogglePalette: document.getElementById("btn-toggle-palette"),
    questionPaletteGrid: document.getElementById("question-palette-grid"),

    questionStage: document.getElementById("question-stage"),
    qIndexBadge: document.getElementById("q-index-badge"),
    qChapterLabel: document.getElementById("q-chapter-label"),
    qCriticalLiveTag: document.getElementById("q-critical-live-tag"),
    qContent: document.getElementById("q-content"),
    qImageWrap: document.getElementById("q-image-wrap"),
    qImage: document.getElementById("q-image"),
    qOptionsList: document.getElementById("q-options-list"),
    qLiveTipBox: document.getElementById("q-live-tip-box"),
    qLiveTipText: document.getElementById("q-live-tip-text"),
    btnPrevQ: document.getElementById("btn-prev-q"),
    btnNextQ: document.getElementById("btn-next-q"),

    btnResultHome: document.getElementById("btn-result-home"),
    resultExamName: document.getElementById("result-exam-name"),
    btnRetryExam: document.getElementById("btn-retry-exam"),
    resultBanner: document.getElementById("result-banner"),
    resultStatusKicker: document.getElementById("result-status-kicker"),
    resultStatusHeading: document.getElementById("result-status-heading"),
    resultScorePill: document.getElementById("result-score-pill"),
    resultReasonText: document.getElementById("result-reason-text"),
    statCorrect: document.getElementById("stat-correct"),
    statWrong: document.getElementById("stat-wrong"),
    statCritWrong: document.getElementById("stat-crit-wrong"),
    statDuration: document.getElementById("stat-duration"),
    countFilterAll: document.getElementById("count-filter-all"),
    countFilterWrong: document.getElementById("count-filter-wrong"),
    countFilterCritical: document.getElementById("count-filter-critical"),
    reviewList: document.getElementById("review-list"),

    lightbox: document.getElementById("lightbox"),
    lightboxImg: document.getElementById("lightbox-img"),
    btnCloseLightbox: document.getElementById("btn-close-lightbox"),

    modalBackdrop: document.getElementById("modal-backdrop"),
    modalTitle: document.getElementById("modal-title"),
    modalDesc: document.getElementById("modal-desc"),
    btnModalCancel: document.getElementById("btn-modal-cancel"),
    btnModalConfirm: document.getElementById("btn-modal-confirm")
  };

  /* ========================================================================
     Persistence (localStorage)
     ======================================================================== */
  function loadPersistedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { exams: {}, wrongIds: [], lastRandom: null, examSetIds: null, setVersion: 1 };
      const parsed = JSON.parse(raw);
      return {
        exams: parsed && typeof parsed.exams === "object" ? parsed.exams : {},
        wrongIds: Array.isArray(parsed && parsed.wrongIds) ? parsed.wrongIds : [],
        lastRandom: parsed && parsed.lastRandom ? parsed.lastRandom : null,
        examSetIds: Array.isArray(parsed && parsed.examSetIds) ? parsed.examSetIds : null,
        setVersion: Number.isInteger(parsed && parsed.setVersion) && parsed.setVersion >= 1 ? parsed.setVersion : 1
      };
    } catch (_) {
      return { exams: {}, wrongIds: [], lastRandom: null, examSetIds: null, setVersion: 1 };
    }
  }

  function savePersistedState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch (_) {
      // Ignore quota errors in private mode
    }
  }

  /* ========================================================================
     Exam Generation (20 Fixed Exams + Random Class B Exam)
     ======================================================================== */
  function buildFixedExams(questions, shuffle) {
    const buckets = Array.from({ length: FIXED_EXAM_COUNT }, () => []);
    const criticals = questions.filter((q) => q.isCritical);
    const orderedCriticals = shuffle ? shuffleArray(criticals) : criticals;

    // 60 critical questions -> exact 3 critical questions per fixed exam
    orderedCriticals.forEach((q, idx) => {
      buckets[idx % FIXED_EXAM_COUNT].push(q);
    });

    // 540 non-critical questions balanced per chapter -> exact 27 per fixed exam
    if (shuffle) {
      let cursor = 0;
      for (let ch = 1; ch <= 6; ch++) {
        const chPool = shuffleArray(questions.filter((q) => q.chapter === ch && !q.isCritical));
        chPool.forEach((q) => {
          buckets[cursor % FIXED_EXAM_COUNT].push(q);
          cursor++;
        });
      }
    } else {
      const nonCriticals = questions.filter((q) => !q.isCritical);
      nonCriticals.forEach((q, idx) => {
        buckets[idx % FIXED_EXAM_COUNT].push(q);
      });
    }

    // Sort each exam ascending by question ID (rules -> kỹ thuật -> biển báo -> sa hình)
    buckets.forEach((arr) => arr.sort((a, b) => a.id - b.id));
    return buckets;
  }

  function shuffleArray(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function loadOrBuildFixedExams(questions) {
    if (
      Array.isArray(persisted.examSetIds) &&
      persisted.examSetIds.length === FIXED_EXAM_COUNT
    ) {
      const restored = persisted.examSetIds.map((idList) =>
        Array.isArray(idList) ? idList.map((id) => questionById.get(id)).filter(Boolean) : []
      );
      const isValid = restored.every((arr) => arr.length === EXAM_SIZE);
      if (isValid) return restored;
    }
    return buildFixedExams(questions, false);
  }

  function createNewExamSet() {
    fixedExams = buildFixedExams(allQuestions, true);
    persisted.examSetIds = fixedExams.map((arr) => arr.map((q) => q.id));
    persisted.setVersion = (persisted.setVersion || 1) + 1;
    persisted.exams = {};
    savePersistedState();
    renderHome();
  }

  function pickRandomItems(pool, count) {
    return shuffleArray(pool).slice(0, Math.min(count, pool.length));
  }

  function generateRandomClassBExam() {
    // Official Cục CSGT Class B 30-question exam distribution with 1-2 critical questions
    const critCount = Math.random() < 0.5 ? 1 : 2;
    const critPool = allQuestions.filter((q) => q.isCritical);
    const ch1NonCrit = allQuestions.filter((q) => q.chapter === 1 && !q.isCritical);
    const ch2NonCrit = allQuestions.filter((q) => q.chapter === 2 && !q.isCritical);
    const ch3NonCrit = allQuestions.filter((q) => q.chapter === 3 && !q.isCritical);
    const ch4NonCrit = allQuestions.filter((q) => q.chapter === 4 && !q.isCritical);
    const ch5Pool = allQuestions.filter((q) => q.chapter === 5);
    const ch6Pool = allQuestions.filter((q) => q.chapter === 6);

    const selected = [
      ...pickRandomItems(critPool, critCount),
      ...pickRandomItems(ch1NonCrit, 9 - critCount),
      ...pickRandomItems(ch2NonCrit, 1),
      ...pickRandomItems(ch3NonCrit, 1),
      ...pickRandomItems(ch4NonCrit, 1),
      ...pickRandomItems(ch5Pool, 9),
      ...pickRandomItems(ch6Pool, 9)
    ];

    selected.sort((a, b) => a.id - b.id);
    return selected;
  }

  /* ========================================================================
     View Switching
     ======================================================================== */
  function showView(name) {
    Object.keys(views).forEach((key) => {
      const isTarget = key === name;
      views[key].hidden = !isTarget;
      views[key].classList.toggle("active", isTarget);
    });
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  }

  /* ========================================================================
     Home Screen Rendering
     ======================================================================== */
  function renderHome() {
    // Calculate passed count across 20 fixed exams
    let passedCount = 0;
    for (let i = 1; i <= FIXED_EXAM_COUNT; i++) {
      const rec = persisted.exams[String(i)];
      if (rec && rec.passed) passedCount++;
    }

    const pct = Math.round((passedCount / FIXED_EXAM_COUNT) * 100);
    els.homeProgressLabel.innerHTML = `Tiến độ: <strong>${passedCount}/${FIXED_EXAM_COUNT}</strong> đề đạt`;
    els.homeProgressFill.style.width = `${pct}%`;

    const setLabel = persisted.setVersion > 1 ? `Bộ đề #${persisted.setVersion} • ` : "";
    els.examSetCaption.textContent = `${setLabel}30 câu • 20 phút • Đạt ≥ 27/30`;

    // Valid wrong IDs count
    const validWrongIds = persisted.wrongIds.filter((id) => questionById.has(id));
    if (validWrongIds.length !== persisted.wrongIds.length) {
      persisted.wrongIds = validWrongIds;
      savePersistedState();
    }
    els.wrongCountBadge.textContent = String(validWrongIds.length);

    // Build 3-column Bento tiles: 1 Random + 20 Fixed = 21 tiles (7 full rows x 3 cols)
    const frag = document.createDocumentFragment();

    // Tile 0: Đề ngẫu nhiên
    const randomBtn = document.createElement("button");
    randomBtn.type = "button";
    randomBtn.className = "exam-tile exam-tile-random";
    const randSub = persisted.lastRandom
      ? `Gần nhất: ${persisted.lastRandom.score}/${persisted.lastRandom.total}`
      : "30 câu chuẩn";
    randomBtn.innerHTML = `
      <div class="tile-top">
        <span class="tile-random-icon" aria-hidden="true">✦</span>
        <span class="tile-tag-subtle">Bốc mới</span>
      </div>
      <div>
        <div class="tile-title">Đề ngẫu nhiên</div>
        <div class="tile-meta">${randSub}</div>
      </div>
    `;
    randomBtn.addEventListener("click", () => startExam("random", 0));
    frag.appendChild(randomBtn);

    // Tiles 1..20: Đề số 1 -> Đề số 20
    for (let num = 1; num <= FIXED_EXAM_COUNT; num++) {
      const rec = persisted.exams[String(num)];
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "exam-tile";

      let badgeHtml = `<span class="tile-tag-subtle">30 câu</span>`;
      let metaHtml = `<div class="tile-meta">Chưa làm</div>`;

      if (rec) {
        if (rec.passed) {
          badgeHtml = `<span class="tile-status-badge pass" title="Đạt" aria-label="Đạt">✓</span>`;
          metaHtml = `<div class="tile-meta"><span class="tile-score-pass">${rec.score}/${rec.total}</span> • Đạt</div>`;
        } else {
          badgeHtml = `<span class="tile-status-badge fail" title="Trượt" aria-label="Trượt">✕</span>`;
          metaHtml = `<div class="tile-meta"><span class="tile-score-fail">${rec.score}/${rec.total}</span> • Trượt</div>`;
        }
      }

      tile.innerHTML = `
        <div class="tile-top">
          <span class="tile-tag-subtle">#${String(num).padStart(2, "0")}</span>
          ${badgeHtml}
        </div>
        <div>
          <div class="tile-title">Đề số ${num}</div>
          ${metaHtml}
        </div>
      `;
      tile.addEventListener("click", () => openOrStartFixedExam(num));
      frag.appendChild(tile);
    }

    els.examBentoGrid.innerHTML = "";
    els.examBentoGrid.appendChild(frag);
  }

  /* ========================================================================
     Open Saved Result (if already completed) or Start Fresh Fixed Exam
     ======================================================================== */
  function openOrStartFixedExam(examNumber) {
    const rec = persisted.exams[String(examNumber)];
    const questions = fixedExams[examNumber - 1] ? fixedExams[examNumber - 1].slice() : [];
    if (
      rec &&
      Array.isArray(rec.answers) &&
      rec.answers.length === questions.length &&
      questions.length > 0
    ) {
      stopTimer();
      session = {
        mode: "fixed",
        examNumber,
        title: `Đề số ${examNumber}`,
        questions,
        answers: rec.answers.slice(),
        currentIndex: 0,
        durationSec: EXAM_DURATION_SEC,
        remainingSec: 0,
        startedAt: Date.now(),
        timerId: null,
        instantTip: false,
        graded: {
          correctCount: rec.score,
          total: rec.total,
          wrongCount: rec.total - rec.score,
          wrongCriticalCount: rec.wrongCritical || 0,
          passed: Boolean(rec.passed),
          elapsedSec: rec.elapsedSec || 312,
          isStandard30: true
        },
        reviewFilter: "all"
      };
      renderResultView();
      showView("result");
      return;
    }
    startExam("fixed", examNumber);
  }

  /* ========================================================================
     Start Exam / Practice Session
     ======================================================================== */
  function startExam(mode, examNumber) {
    stopTimer();

    let questions = [];
    let title = "";
    let durationSec = EXAM_DURATION_SEC;
    let allowInstantTip = false;

    if (mode === "fixed") {
      questions = fixedExams[examNumber - 1].slice();
      title = `Đề số ${examNumber}`;
    } else if (mode === "random") {
      questions = generateRandomClassBExam();
      title = "Đề ngẫu nhiên";
    } else if (mode === "critical60") {
      questions = allQuestions.filter((q) => q.isCritical);
      title = "60 Câu điểm liệt";
      durationSec = 40 * 60;
      allowInstantTip = true;
    } else if (mode === "wrong") {
      const wrongQs = persisted.wrongIds
        .map((id) => questionById.get(id))
        .filter(Boolean)
        .sort((a, b) => a.id - b.id);
      if (wrongQs.length === 0) {
        openModal(
          "Chưa có câu hay sai",
          "Danh sách câu sai hiện đang trống. Khi bạn làm sai câu nào trong lúc thi thử, câu đó sẽ tự động lưu vào đây để ôn lại.",
          "Đã hiểu",
          null,
          true
        );
        return;
      }
      questions = wrongQs;
      title = `Câu hay sai (${wrongQs.length})`;
      durationSec = Math.max(15, Math.ceil((wrongQs.length * 40) / 60)) * 60;
      allowInstantTip = true;
    }

    session = {
      mode,
      examNumber,
      title,
      questions,
      answers: new Array(questions.length).fill(null),
      currentIndex: 0,
      durationSec,
      remainingSec: durationSec,
      startedAt: Date.now(),
      timerId: null,
      instantTip: false,
      graded: null,
      reviewFilter: "all"
    };

    els.examTitleBadge.textContent = title;
    els.btnInstantTip.hidden = !allowInstantTip;
    els.btnInstantTip.classList.remove("active");
    els.btnInstantTip.textContent = "Hiện mẹo";

    // Collapse palette initially for clean mobile focus
    setPaletteExpanded(false);
    renderPaletteGrid();
    renderCurrentQuestion();
    startTimer();
    showView("exam");
  }

  /* ========================================================================
     Timer
     ======================================================================== */
  function formatTime(sec) {
    const safe = Math.max(0, sec);
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function startTimer() {
    updateTimerUI();
    session.timerId = window.setInterval(() => {
      session.remainingSec -= 1;
      updateTimerUI();
      if (session.remainingSec <= 0) {
        stopTimer();
        gradeAndShowResult();
      }
    }, 1000);
  }

  function stopTimer() {
    if (session.timerId !== null) {
      clearInterval(session.timerId);
      session.timerId = null;
    }
  }

  function updateTimerUI() {
    els.timerText.textContent = formatTime(session.remainingSec);
    els.timerPill.classList.toggle("urgent", session.remainingSec <= 120);
  }

  /* ========================================================================
     Question Palette & Question Rendering
     ======================================================================== */
  function setPaletteExpanded(expanded) {
    els.btnTogglePalette.setAttribute("aria-expanded", expanded ? "true" : "false");
    els.questionPaletteGrid.hidden = !expanded;
  }

  function renderPaletteGrid() {
    const total = session.questions.length;
    const answeredCount = session.answers.filter((a) => a !== null).length;
    els.answeredProgressText.textContent = `Đã chọn ${answeredCount}/${total}`;

    const frag = document.createDocumentFragment();
    for (let i = 0; i < total; i++) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "palette-cell";
      if (session.answers[i] !== null) cell.classList.add("answered");
      if (i === session.currentIndex) cell.classList.add("current");
      cell.textContent = String(i + 1);
      cell.addEventListener("click", () => {
        session.currentIndex = i;
        renderCurrentQuestion();
        updatePaletteHighlights();
      });
      frag.appendChild(cell);
    }
    els.questionPaletteGrid.innerHTML = "";
    els.questionPaletteGrid.appendChild(frag);
  }

  function updatePaletteHighlights() {
    const total = session.questions.length;
    const answeredCount = session.answers.filter((a) => a !== null).length;
    els.answeredProgressText.textContent = `Đã chọn ${answeredCount}/${total}`;

    const cells = els.questionPaletteGrid.children;
    for (let i = 0; i < cells.length; i++) {
      cells[i].classList.toggle("answered", session.answers[i] !== null);
      cells[i].classList.toggle("current", i === session.currentIndex);
    }
  }

  function renderCurrentQuestion() {
    const total = session.questions.length;
    const idx = session.currentIndex;
    const q = session.questions[idx];
    const selected = session.answers[idx];

    els.qIndexBadge.textContent = `Câu ${idx + 1}/${total}`;
    els.qChapterLabel.textContent = `${CHAPTER_NAMES[q.chapter] || `Chương ${q.chapter}`} • #${q.id}`;

    // Show critical tag during practice if in critical60 mode or instantTip revealed
    const showLiveFeedback = session.instantTip && selected !== null;
    els.qCriticalLiveTag.hidden = !(session.mode === "critical60" || (showLiveFeedback && q.isCritical));

    els.qContent.textContent = q.question;

    if (q.image) {
      els.qImageWrap.hidden = false;
      els.qImage.src = q.image;
      els.qImage.alt = `Hình minh họa câu ${q.id}`;
    } else {
      els.qImageWrap.hidden = true;
      els.qImage.removeAttribute("src");
    }

    // Render options
    const frag = document.createDocumentFragment();
    q.options.forEach((optText, oi) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-card";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", selected === oi ? "true" : "false");

      if (showLiveFeedback) {
        if (oi === q.answer) {
          btn.classList.add("is-correct");
        } else if (selected === oi) {
          btn.classList.add("is-wrong");
        }
      } else if (selected === oi) {
        btn.classList.add("selected");
      }

      const badgeLabel = showLiveFeedback && oi === q.answer
        ? "✓"
        : showLiveFeedback && selected === oi && oi !== q.answer
        ? "✕"
        : String(oi + 1);

      btn.innerHTML = `
        <span class="option-badge">${badgeLabel}</span>
        <span class="option-text"></span>
      `;
      btn.querySelector(".option-text").textContent = optText;

      btn.addEventListener("click", () => selectOption(oi));
      frag.appendChild(btn);
    });

    els.qOptionsList.innerHTML = "";
    els.qOptionsList.appendChild(frag);

    // Live tip box (only in practice modes when instantTip is active and user answered)
    if (showLiveFeedback && q.tip) {
      els.qLiveTipBox.hidden = false;
      els.qLiveTipText.textContent = q.tip;
    } else {
      els.qLiveTipBox.hidden = true;
    }

    // Prev / Next button state
    els.btnPrevQ.disabled = idx === 0;
    if (idx === total - 1) {
      els.btnNextQ.querySelector("span").textContent = "Nộp bài";
    } else {
      els.btnNextQ.querySelector("span").textContent = "Câu tiếp";
    }
  }

  function selectOption(optionIndex) {
    session.answers[session.currentIndex] = optionIndex;
    updatePaletteHighlights();
    renderCurrentQuestion();
  }

  function goPrevQuestion() {
    if (session.currentIndex > 0) {
      session.currentIndex -= 1;
      updatePaletteHighlights();
      renderCurrentQuestion();
    }
  }

  function goNextQuestion() {
    if (session.currentIndex < session.questions.length - 1) {
      session.currentIndex += 1;
      updatePaletteHighlights();
      renderCurrentQuestion();
    } else {
      requestSubmitExam();
    }
  }

  /* ========================================================================
     Submit & Grading
     ======================================================================== */
  function requestSubmitExam() {
    const unanswered = session.answers.filter((a) => a === null).length;
    if (unanswered > 0) {
      openModal(
        "Xác nhận nộp bài?",
        `Bạn còn ${unanswered} câu chưa chọn đáp án. Những câu bỏ trống sẽ tính là chưa đúng.`,
        "Nộp bài ngay",
        () => gradeAndShowResult(),
        false
      );
    } else {
      gradeAndShowResult();
    }
  }

  function gradeAndShowResult() {
    stopTimer();
    closeModal();

    const total = session.questions.length;
    let correctCount = 0;
    let wrongCriticalCount = 0;
    const wrongSet = new Set(persisted.wrongIds);

    session.questions.forEach((q, idx) => {
      const choice = session.answers[idx];
      const isRight = choice === q.answer;
      if (isRight) {
        correctCount++;
        // If practicing "Câu hay sai" and user got it right, graduate it out of wrong list
        if (session.mode === "wrong") {
          wrongSet.delete(q.id);
        }
      } else {
        if (q.isCritical) wrongCriticalCount++;
        // Save wrong question (when user picked wrong answer, or missed in standard exam)
        if (choice !== null || session.mode === "fixed" || session.mode === "random") {
          wrongSet.add(q.id);
        }
      }
    });

    persisted.wrongIds = Array.from(wrongSet);

    const isStandard30 = session.mode === "fixed" || session.mode === "random";
    const minRequired = isStandard30 ? PASS_SCORE : total;
    const passed = correctCount >= minRequired && wrongCriticalCount === 0;

    const elapsedSec = Math.max(1, Math.min(session.durationSec, Math.round((Date.now() - session.startedAt) / 1000)));

    if (session.mode === "fixed") {
      persisted.exams[String(session.examNumber)] = {
        score: correctCount,
        total,
        passed,
        wrongCritical: wrongCriticalCount,
        elapsedSec,
        answers: session.answers.slice(),
        updatedAt: Date.now()
      };
    } else if (session.mode === "random") {
      persisted.lastRandom = {
        score: correctCount,
        total,
        passed,
        wrongCritical: wrongCriticalCount,
        updatedAt: Date.now()
      };
    }

    savePersistedState();

    session.graded = {
      correctCount,
      total,
      wrongCount: total - correctCount,
      wrongCriticalCount,
      passed,
      elapsedSec,
      isStandard30
    };
    session.reviewFilter = "all";

    renderResultView();
    showView("result");
  }

  /* ========================================================================
     Result & Explanation Rendering
     ======================================================================== */
  function renderResultView() {
    const g = session.graded;
    els.resultExamName.textContent = session.title;
    els.resultBanner.classList.toggle("pass", g.passed);
    els.resultBanner.classList.toggle("fail", !g.passed);

    els.resultStatusKicker.textContent = g.isStandard30 ? "KẾT QUẢ SÁT HẠCH HẠNG B" : "KẾT QUẢ ÔN TẬP";
    els.resultStatusHeading.textContent = g.passed ? "ĐẠT ✦" : "TRƯỢT";
    els.resultScorePill.textContent = `${g.correctCount}/${g.total}`;

    if (g.passed) {
      els.resultReasonText.textContent = g.isStandard30
        ? `Xuất sắc! Bạn đạt ${g.correctCount}/${g.total} câu (≥ 27/30) và không sai câu điểm liệt.`
        : `Hoàn thành tuyệt đối ${g.correctCount}/${g.total} câu hỏi ôn tập!`;
    } else if (g.wrongCriticalCount > 0 && g.isStandard30 && g.correctCount >= PASS_SCORE) {
      els.resultReasonText.textContent = `Trượt do sai câu điểm liệt (${g.wrongCriticalCount} câu điểm liệt chưa đúng) dù đạt ${g.correctCount}/${g.total} điểm.`;
    } else if (g.wrongCriticalCount > 0) {
      els.resultReasonText.textContent = `Trượt do sai câu điểm liệt (${g.wrongCriticalCount} câu) và chưa đủ điểm đạt yêu cầu.`;
    } else {
      els.resultReasonText.textContent = `Chưa đạt mức tối thiểu 27/30 câu đúng (bạn đạt ${g.correctCount}/${g.total} câu).`;
    }

    els.statCorrect.textContent = String(g.correctCount);
    els.statWrong.textContent = String(g.wrongCount);
    els.statCritWrong.textContent = String(g.wrongCriticalCount);
    els.statDuration.textContent = formatTime(g.elapsedSec);

    const critTotal = session.questions.filter((q) => q.isCritical).length;
    els.countFilterAll.textContent = String(g.total);
    els.countFilterWrong.textContent = String(g.wrongCount);
    els.countFilterCritical.textContent = String(critTotal);

    updateFilterPillsUI();
    renderReviewCards();
  }

  function updateFilterPillsUI() {
    const buttons = document.querySelectorAll(".filter-pill");
    buttons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.filter === session.reviewFilter);
    });
  }

  function renderReviewCards() {
    const filter = session.reviewFilter;
    const frag = document.createDocumentFragment();
    let shown = 0;

    session.questions.forEach((q, idx) => {
      const userChoice = session.answers[idx];
      const isCorrect = userChoice === q.answer;

      if (filter === "wrong" && isCorrect) return;
      if (filter === "critical" && !q.isCritical) return;
      shown++;

      const card = document.createElement("article");
      card.className = "review-card";

      const statusText = isCorrect ? "✓ Đúng" : userChoice === null ? "✕ Bỏ trống" : "✕ Chọn sai";
      const statusClass = isCorrect ? "correct" : "wrong";
      const critBadge = q.isCritical ? `<span class="tag-critical">ĐIỂM LIỆT</span>` : "";

      const metaDiv = document.createElement("div");
      metaDiv.className = "question-meta-row";
      metaDiv.innerHTML = `
        <span class="q-number-pill">Câu ${idx + 1}</span>
        <span class="review-status-pill ${statusClass}">${statusText}</span>
        <span class="q-chapter-text">#${q.id}</span>
        ${critBadge}
      `;
      card.appendChild(metaDiv);

      const h3 = document.createElement("h3");
      h3.className = "q-heading";
      h3.textContent = q.question;
      card.appendChild(h3);

      if (q.image) {
        const fig = document.createElement("figure");
        fig.className = "q-figure";
        fig.innerHTML = `
          <img src="${q.image}" alt="Hình câu ${q.id}" loading="lazy">
          <figcaption class="zoom-hint">Chạm ảnh để phóng to</figcaption>
        `;
        fig.addEventListener("click", () => openLightbox(q.image, `Hình câu ${q.id}`));
        card.appendChild(fig);
      }

      const optStack = document.createElement("div");
      optStack.className = "options-stack";
      q.options.forEach((optText, oi) => {
        const row = document.createElement("div");
        row.className = "option-card";
        let badgeSymbol = String(oi + 1);

        if (oi === q.answer) {
          row.classList.add("is-correct");
          badgeSymbol = "✓";
        } else if (userChoice === oi) {
          row.classList.add("is-wrong");
          badgeSymbol = "✕";
        }

        row.innerHTML = `
          <span class="option-badge">${badgeSymbol}</span>
          <span class="option-text"></span>
        `;
        row.querySelector(".option-text").textContent = optText;
        optStack.appendChild(row);
      });
      card.appendChild(optStack);

      if (q.tip) {
        const tipDiv = document.createElement("div");
        tipDiv.className = "tip-box";
        tipDiv.innerHTML = `
          <div class="tip-title">✦ Mẹo ghi nhớ</div>
          <p class="tip-body"></p>
        `;
        tipDiv.querySelector(".tip-body").textContent = q.tip;
        card.appendChild(tipDiv);
      }

      frag.appendChild(card);
    });

    els.reviewList.innerHTML = "";
    if (shown === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-filter-card";
      empty.textContent = filter === "wrong"
        ? "✦ Không có câu trả lời sai nào trong bài thi này!"
        : "Không có câu hỏi nào thuộc bộ lọc này.";
      els.reviewList.appendChild(empty);
    } else {
      els.reviewList.appendChild(frag);
    }
  }

  /* ========================================================================
     Lightbox & Custom Bento Modal
     ======================================================================== */
  function openLightbox(src, alt) {
    if (!src) return;
    els.lightboxImg.src = src;
    els.lightboxImg.alt = alt || "Hình phóng to";
    els.lightbox.hidden = false;
  }

  function closeLightbox() {
    els.lightbox.hidden = true;
    els.lightboxImg.removeAttribute("src");
  }

  function openModal(title, desc, confirmLabel, onConfirm, singleButton) {
    els.modalTitle.textContent = title;
    els.modalDesc.textContent = desc;
    els.btnModalConfirm.textContent = confirmLabel || "Đồng ý";
    els.btnModalCancel.hidden = Boolean(singleButton);
    modalConfirmCallback = onConfirm;
    els.modalBackdrop.hidden = false;
  }

  function closeModal() {
    els.modalBackdrop.hidden = true;
    modalConfirmCallback = null;
  }

  /* ========================================================================
     Event Listeners (Buttons, Touch Swipe, Keyboard)
     ======================================================================== */
  function bindEvents() {
    els.btnCritical60.addEventListener("click", () => startExam("critical60", 0));
    els.btnWrongList.addEventListener("click", () => startExam("wrong", 0));

    els.btnShuffleSets.addEventListener("click", () => {
      openModal(
        "Tạo bộ 20 đề mới?",
        "Hệ thống sẽ xáo trộn lại toàn bộ 600 câu thành 20 đề ngẫu nhiên mới (mỗi đề 30 câu, đủ 3 câu điểm liệt) và đặt lại tiến độ 20 đề về 0/20. Danh sách \"Câu hay sai\" vẫn được giữ nguyên.",
        "Tạo bộ mới",
        () => createNewExamSet(),
        false
      );
    });

    els.btnExamBack.addEventListener("click", () => {
      const answeredCount = session.answers.filter((a) => a !== null).length;
      if (answeredCount > 0) {
        openModal(
          "Thoát bài đang làm?",
          `Bạn đã chọn ${answeredCount}/${session.questions.length} câu. Nếu thoát bây giờ kết quả lượt này sẽ không lưu.`,
          "Thoát về trang chủ",
          () => {
            stopTimer();
            renderHome();
            showView("home");
          },
          false
        );
      } else {
        stopTimer();
        renderHome();
        showView("home");
      }
    });

    els.btnSubmitExam.addEventListener("click", requestSubmitExam);

    els.btnTogglePalette.addEventListener("click", () => {
      const isExpanded = els.btnTogglePalette.getAttribute("aria-expanded") === "true";
      setPaletteExpanded(!isExpanded);
    });

    els.btnInstantTip.addEventListener("click", () => {
      session.instantTip = !session.instantTip;
      els.btnInstantTip.classList.toggle("active", session.instantTip);
      els.btnInstantTip.textContent = session.instantTip ? "Đang hiện mẹo" : "Hiện mẹo";
      renderCurrentQuestion();
    });

    els.qImageWrap.addEventListener("click", () => {
      const q = session.questions[session.currentIndex];
      if (q && q.image) openLightbox(q.image, `Hình minh họa câu ${q.id}`);
    });

    els.btnPrevQ.addEventListener("click", goPrevQuestion);
    els.btnNextQ.addEventListener("click", goNextQuestion);

    // Touch swipe left/right on question stage
    let touchStartX = 0;
    let touchStartY = 0;
    els.questionStage.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length !== 1) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );

    els.questionStage.addEventListener(
      "touchend",
      (e) => {
        if (e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          if (dx < 0 && session.currentIndex < session.questions.length - 1) {
            goNextQuestion();
          } else if (dx > 0 && session.currentIndex > 0) {
            goPrevQuestion();
          }
        }
      },
      { passive: true }
    );

    // Result actions
    els.btnResultHome.addEventListener("click", () => {
      renderHome();
      showView("home");
    });

    els.btnRetryExam.addEventListener("click", () => {
      startExam(session.mode, session.examNumber);
    });

    document.querySelectorAll(".filter-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        session.reviewFilter = btn.dataset.filter || "all";
        updateFilterPillsUI();
        renderReviewCards();
      });
    });

    // Lightbox & Modal
    els.btnCloseLightbox.addEventListener("click", closeLightbox);
    els.lightbox.addEventListener("click", (e) => {
      if (e.target === els.lightbox) closeLightbox();
    });

    els.btnModalCancel.addEventListener("click", closeModal);
    els.modalBackdrop.addEventListener("click", (e) => {
      if (e.target === els.modalBackdrop) closeModal();
    });
    els.btnModalConfirm.addEventListener("click", () => {
      const fn = modalConfirmCallback;
      closeModal();
      if (typeof fn === "function") fn();
    });

    // Keyboard shortcuts (Desktop support)
    document.addEventListener("keydown", (e) => {
      if (!els.lightbox.hidden) {
        if (e.key === "Escape") closeLightbox();
        return;
      }
      if (!els.modalBackdrop.hidden) {
        if (e.key === "Escape") closeModal();
        return;
      }
      if (!views.exam.hidden) {
        if (e.key === "ArrowLeft") {
          goPrevQuestion();
        } else if (e.key === "ArrowRight") {
          if (session.currentIndex < session.questions.length - 1) goNextQuestion();
        } else if (["1", "2", "3", "4"].includes(e.key)) {
          const idx = Number(e.key) - 1;
          const q = session.questions[session.currentIndex];
          if (q && idx < q.options.length) selectOption(idx);
        }
      }
    });
  }

  /* ========================================================================
     PWA Service Worker Registration & Full Offline Image Precache
     ======================================================================== */
  function registerServiceWorker(questions) {
    if (!("serviceWorker" in navigator)) return;

    const imageUrls = Array.from(
      new Set(questions.map((q) => q.image).filter(Boolean))
    );

    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data && event.data.type === "OFFLINE_READY") {
        els.homeOfflineBadge.hidden = false;
      }
    });

    navigator.serviceWorker
      .register("sw.js")
      .then((reg) => {
        const sendPrecacheList = (worker) => {
          if (worker) {
            worker.postMessage({
              type: "PRECACHE_IMAGES",
              urls: imageUrls
            });
          }
        };

        if (reg.active) {
          sendPrecacheList(reg.active);
        }
        navigator.serviceWorker.ready.then((readyReg) => {
          sendPrecacheList(readyReg.active);
        });
      })
      .catch(() => {
        // Ignore SW errors on file:// protocol
      });
  }

  /* ========================================================================
     Bootstrap
     ======================================================================== */
  async function init() {
    bindEvents();
    try {
      const res = await fetch("data/questions.json");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      allQuestions = data;
      questionById = new Map(data.map((q) => [q.id, q]));
      fixedExams = loadOrBuildFixedExams(data);
      renderHome();
      registerServiceWorker(data);
    } catch (err) {
      els.examBentoGrid.innerHTML = `
        <div class="empty-filter-card" style="grid-column: 1 / -1;">
          Không tải được dữ liệu <code>data/questions.json</code>. Hãy mở ứng dụng qua HTTP Server local.
        </div>
      `;
    }
  }

  init();
})();
