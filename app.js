(() => {
  "use strict";

  const state = {
    tracks: [],
    media: {},
    selectedId: null,
    mediaMode: null,
    query: [],
    filter: "all",
    playlistMode: null,
    playlistQueue: [],
    playlistIndex: -1,
    repeatOne: false,
    activeView: "home",
    playCounts: {},
    playCountsStatus: "loading",
    personalLibrary: {
      favorites: [],
      recent: [],
    },
    personalReflections: {},
    personalStorageAvailable: true,
    reflectionStorageAvailable: true,
  };

  const VIEW_LABELS = {
    home: "처음",
    library: "음악 보관함",
    journal: "나의 기록",
    meaning: "가사와 의미",
    about: "프로젝트 소개",
  };
  const EDITORIAL_SECTION_HASHES = new Set(["#lyrics-section", "#meaning-section", "#notes-section"]);

  const PLAY_COUNTS_ENDPOINT = "https://book-song-plays-api.vercel.app/api/plays";
  const PLAY_QUALIFICATION_SECONDS = 30;
  const PLAY_RETRY_DELAYS = [3000, 10000];
  const PLAY_REQUEST_TIMEOUT = 8000;
  const PERSONAL_LIBRARY_KEY = "book-song:personal-library:v1";
  const PERSONAL_REFLECTIONS_KEY = "book-song:reflections:v1";
  const RECENT_TRACK_LIMIT = 6;
  const REFLECTION_CHARACTER_LIMIT = 300;
  const playCountFormatter = new Intl.NumberFormat("ko-KR");
  let playbackQualification = null;
  let shareStatusTimer = null;
  let shareInProgress = false;
  let journalEditorDirty = false;
  let journalEditorTrackId = null;

  const elements = {
    siteHeader: document.querySelector(".site-header"),
    skipLink: document.querySelector(".skip-link"),
    mainContent: document.querySelector("#main-content"),
    songCount: document.querySelector("#song-count"),
    heroListen: document.querySelector("#hero-listen"),
    playerCard: document.querySelector("#player-card"),
    selectionStatus: document.querySelector("#selection-status"),
    cover: document.querySelector("#track-cover"),
    coverNumber: document.querySelector("#cover-number"),
    coverTitle: document.querySelector("#cover-title"),
    coverBook: document.querySelector("#cover-book"),
    playerStatus: document.querySelector("#player-status"),
    playerNumber: document.querySelector("#player-number"),
    playerTitle: document.querySelector("#player-title"),
    playerBook: document.querySelector("#player-book"),
    playerUploaded: document.querySelector("#player-uploaded"),
    playerPlayCount: document.querySelector("#player-play-count"),
    playerMessage: document.querySelector("#player-message"),
    playerHook: document.querySelector("#player-hook"),
    shareButtons: Array.from(document.querySelectorAll("[data-share-track]")),
    shareStatus: document.querySelector("#share-status"),
    shareLinkDialog: document.querySelector("#share-link-dialog"),
    shareLinkInput: document.querySelector("#share-link-input"),
    shareLinkClose: document.querySelector("#share-link-close"),
    sourceSwitch: document.querySelector("#source-switch"),
    mediaStage: document.querySelector("#media-stage"),
    mainPlayer: document.querySelector("#main-player"),
    videoPlayer: document.querySelector("#video-player"),
    youtubeStage: document.querySelector("#youtube-stage"),
    mediaEmpty: document.querySelector("#media-empty"),
    shuffleButton: document.querySelector("#shuffle-button"),
    repeatOneButton: document.querySelector("#repeat-one-button"),
    playlistStatus: document.querySelector("#playlist-status"),
    playbackToggleButton: document.querySelector("#playback-toggle-button"),
    playbackToggleLabel: document.querySelector("#playback-toggle-label"),
    playbackPauseIcon: document.querySelector('[data-playback-icon="pause"]'),
    playbackPlayIcon: document.querySelector('[data-playback-icon="play"]'),
    libraryJump: document.querySelector("#library-jump"),
    librarySection: document.querySelector("#library"),
    libraryHeading: document.querySelector("#library-heading"),
    trackSearch: document.querySelector("#track-search"),
    statusFilter: document.querySelector("#status-filter"),
    trackGrid: document.querySelector("#track-grid"),
    resultCount: document.querySelector("#result-count"),
    noResults: document.querySelector("#no-results"),
    libraryJournalStatus: document.querySelector("#library-journal-status"),
    personalLibraryStatus: document.querySelector("#personal-library-status"),
    favoriteTrackList: document.querySelector("#favorite-track-list"),
    favoriteTrackCount: document.querySelector("#favorite-track-count"),
    recentTrackList: document.querySelector("#recent-track-list"),
    recentTrackCount: document.querySelector("#recent-track-count"),
    clearPersonalLibraryButton: document.querySelector("#clear-personal-library-button"),
    clearPersonalLibraryDialog: document.querySelector("#clear-personal-library-dialog"),
    confirmClearPersonalLibrary: document.querySelector("#confirm-clear-personal-library"),
    cancelClearPersonalLibrary: document.querySelector("#cancel-clear-personal-library"),
    journalFavoriteCount: document.querySelector("#journal-favorite-count"),
    journalRecentCount: document.querySelector("#journal-recent-count"),
    journalReflectionCount: document.querySelector("#journal-reflection-count"),
    journalReflectionForm: document.querySelector("#journal-reflection-form"),
    journalTrackSelect: document.querySelector("#journal-track-select"),
    journalTrackQuestion: document.querySelector("#journal-track-question"),
    journalReflectionInput: document.querySelector("#journal-reflection-input"),
    journalReflectionCharacterCount: document.querySelector("#journal-reflection-character-count"),
    journalEditorStatus: document.querySelector("#journal-editor-status"),
    saveJournalReflection: document.querySelector("#save-journal-reflection"),
    deleteJournalReflection: document.querySelector("#delete-journal-reflection"),
    journalReflectionList: document.querySelector("#journal-reflection-list"),
    exportJournalButton: document.querySelector("#export-journal-button"),
    journalManagementHeading: document.querySelector("#journal-management-heading"),
    journalManagementStatus: document.querySelector("#journal-management-status"),
    detailNumber: document.querySelector("#detail-number"),
    detailTitle: document.querySelector("#detail-title"),
    detailSource: document.querySelector("#detail-source"),
    detailUploaded: document.querySelector("#detail-uploaded"),
    detailPlayCount: document.querySelector("#detail-play-count"),
    lyricsText: document.querySelector("#lyrics-text"),
    meaningGrid: document.querySelector("#meaning-grid"),
    detailQuestion: document.querySelector("#detail-question"),
    detailMessage: document.querySelector("#detail-message"),
    detailNarration: document.querySelector("#detail-narration"),
    detailEnding: document.querySelector("#detail-ending"),
    editorialJournalLink: document.querySelector("#editorial-journal-link"),
    viewStatus: document.querySelector("#view-status"),
    viewLinks: Array.from(document.querySelectorAll("[data-view-link]")),
    viewPanels: Array.from(document.querySelectorAll("[data-view-panel]")),
  };

  const text = (element, value) => {
    element.textContent = value || "";
  };

  const selectedTrack = () => state.tracks.find((track) => track.id === state.selectedId);

  const uploadedLabel = (track) => {
    const value = typeof track?.uploadedAt === "string" ? track.uploadedAt : "";
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `업로드 ${value.replaceAll("-", ".")}` : "업로드 날짜 확인 중";
  };

  const playCountLabel = (trackId) => {
    const value = state.playCounts[trackId];
    if (value !== undefined) return `누적 재생 ${playCountFormatter.format(value)}회`;
    return state.playCountsStatus === "loading" ? "누적 재생 확인 중" : "누적 재생 확인 불가";
  };

  const updatePlayCountViews = () => {
    const track = selectedTrack();
    if (track) {
      text(elements.playerUploaded, uploadedLabel(track));
      text(elements.playerPlayCount, playCountLabel(track.id));
      text(elements.detailUploaded, uploadedLabel(track));
      text(elements.detailPlayCount, playCountLabel(track.id));
    }
  };

  const normalizeRequestedTrackId = (value) =>
    typeof value === "string" && /^\d{1,2}$/.test(value) ? value.padStart(2, "0") : value;

  const shareUrlForTrack = (track) => new URL(`share/${track.id}/`, new URL("./", window.location.href)).href;

  const sharePayloadForTrack = (track) => ({
    title: `${track.title} | 책이 노래가 될 때`,
    text: `〈${track.title}〉\n${track.question}\n\n책이 남긴 질문을 노래로 만나 보세요.`,
    url: shareUrlForTrack(track),
  });

  const updateShareButtons = (track) => {
    for (const button of elements.shareButtons) {
      button.disabled = !track;
      if (shareInProgress) {
        button.setAttribute("aria-busy", "true");
        button.setAttribute("aria-disabled", "true");
      } else {
        button.removeAttribute("aria-busy");
        button.removeAttribute("aria-disabled");
      }
      if (!track) {
        button.setAttribute("aria-label", "이 노래 공유하기");
        button.removeAttribute("title");
        continue;
      }
      const label = `이 노래 공유하기: 〈${track.title}〉`;
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
    }
  };

  const showShareStatus = (message) => {
    window.clearTimeout(shareStatusTimer);
    text(elements.shareStatus, message);
    elements.shareStatus.dataset.visible = "true";
    shareStatusTimer = window.setTimeout(() => {
      elements.shareStatus.dataset.visible = "false";
      text(elements.shareStatus, "");
    }, 4000);
  };

  const copyWithTemporaryInput = (value) => {
    const previousFocus = document.activeElement;
    const input = document.createElement("textarea");
    input.className = "clipboard-copy-helper";
    input.value = value;
    input.readOnly = true;
    input.tabIndex = -1;
    document.body.append(input);
    try {
      input.focus({ preventScroll: true });
      input.select();
      if (!document.execCommand("copy")) throw new Error("copy-command-failed");
    } finally {
      input.remove();
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    }
  };

  const copyShareUrl = async (value) => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(value);
        return;
      } catch (error) {
        // 브라우저 권한이 없을 때 동기식 복사 방식으로 한 번 더 시도한다.
      }
    }
    copyWithTemporaryInput(value);
  };

  const shouldUseNativeShare = () =>
    typeof navigator.share === "function" &&
    (navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches);

  const showManualShareLink = (url) => {
    if (typeof elements.shareLinkDialog.showModal !== "function") {
      window.prompt("이 노래를 공유하려면 주소를 복사해 주세요.", url);
      return;
    }
    elements.shareLinkInput.value = url;
    elements.shareLinkDialog.showModal();
    elements.shareLinkInput.focus({ preventScroll: true });
    elements.shareLinkInput.select();
  };

  const shareSelectedTrack = async () => {
    const track = selectedTrack();
    if (!track || shareInProgress) return;
    shareInProgress = true;
    const payload = sharePayloadForTrack(track);
    window.clearTimeout(shareStatusTimer);
    elements.shareStatus.dataset.visible = "false";
    text(elements.shareStatus, "");
    updateShareButtons(track);
    try {
      if (shouldUseNativeShare()) {
        try {
          await navigator.share(payload);
          showShareStatus(`〈${track.title}〉 공유를 완료했습니다.`);
          return;
        } catch (error) {
          if (error?.name === "AbortError") {
            showShareStatus(`〈${track.title}〉 공유를 취소했습니다.`);
            return;
          }
        }
      }
      await copyShareUrl(payload.url);
      showShareStatus(`〈${track.title}〉 링크를 복사했습니다.`);
    } catch (error) {
      showManualShareLink(payload.url);
    } finally {
      shareInProgress = false;
      updateShareButtons(selectedTrack());
    }
  };

  const emptyPersonalLibrary = () => ({ favorites: [], recent: [] });

  const normalizePersonalTrackIds = (values) => {
    if (!Array.isArray(values)) return [];
    const validIds = new Set(state.tracks.map((track) => track.id));
    const normalizedIds = [];
    for (const value of values) {
      if (typeof value !== "string" && !Number.isInteger(value)) continue;
      const normalized = normalizeRequestedTrackId(String(value));
      if (!validIds.has(normalized) || normalizedIds.includes(normalized)) continue;
      normalizedIds.push(normalized);
    }
    return normalizedIds;
  };

  const parsePersonalLibrary = (rawValue) => {
    if (!rawValue) return emptyPersonalLibrary();
    try {
      const parsed = JSON.parse(rawValue);
      return {
        favorites: normalizePersonalTrackIds(parsed?.favorites),
        recent: normalizePersonalTrackIds(parsed?.recent).slice(0, RECENT_TRACK_LIMIT),
      };
    } catch (error) {
      return emptyPersonalLibrary();
    }
  };

  const personalLibraryIsEmpty = () =>
    state.personalLibrary.favorites.length === 0 && state.personalLibrary.recent.length === 0;

  const reflectionEntries = () =>
    Object.entries(state.personalReflections)
      .map(([trackId, reflection]) => ({
        track: state.tracks.find((track) => track.id === trackId),
        reflection,
      }))
      .filter((item) => item.track)
      .sort((left, right) => right.reflection.updatedAt.localeCompare(left.reflection.updatedAt));

  const personalRecordsAreEmpty = () =>
    personalLibraryIsEmpty() && reflectionEntries().length === 0;

  const setRecordStatus = (status, message, kind = "notice") => {
    text(status, message);
    if (message) status.dataset.kind = kind;
    else status.removeAttribute("data-kind");
  };

  const setPersonalLibraryStatus = (message, kind) => {
    for (const status of [elements.personalLibraryStatus, elements.libraryJournalStatus]) {
      setRecordStatus(status, message, kind);
    }
  };

  const showJournalActionStatus = (status, message, kind) => {
    setRecordStatus(status, message, kind);
    text(elements.viewStatus, message);
  };

  const loadPersonalLibrary = () => {
    try {
      state.personalLibrary = parsePersonalLibrary(localStorage.getItem(PERSONAL_LIBRARY_KEY));
      state.personalStorageAvailable = true;
    } catch (error) {
      state.personalLibrary = emptyPersonalLibrary();
      state.personalStorageAvailable = false;
    }
  };

  const persistPersonalLibrary = () => {
    try {
      if (personalLibraryIsEmpty()) {
        localStorage.removeItem(PERSONAL_LIBRARY_KEY);
      } else {
        localStorage.setItem(PERSONAL_LIBRARY_KEY, JSON.stringify(state.personalLibrary));
      }
      state.personalStorageAvailable = true;
      return true;
    } catch (error) {
      state.personalStorageAvailable = false;
      return false;
    }
  };

  const normalizePersonalReflections = (value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const validIds = new Set(state.tracks.map((track) => track.id));
    const normalized = {};
    for (const [rawTrackId, entry] of Object.entries(value)) {
      const trackId = normalizeRequestedTrackId(String(rawTrackId));
      if (!validIds.has(trackId)) continue;
      const rawText = typeof entry === "string" ? entry : entry?.text;
      const reflectionText = typeof rawText === "string"
        ? rawText.trim().slice(0, REFLECTION_CHARACTER_LIMIT)
        : "";
      if (!reflectionText) continue;
      const rawUpdatedAt = typeof entry === "object" && typeof entry?.updatedAt === "string"
        ? entry.updatedAt
        : "";
      const date = new Date(rawUpdatedAt);
      const updatedAt = Number.isNaN(date.getTime()) ? "" : date.toISOString();
      normalized[trackId] = { text: reflectionText, updatedAt };
    }
    return normalized;
  };

  const parsePersonalReflections = (rawValue) => {
    if (!rawValue) return {};
    try {
      return normalizePersonalReflections(JSON.parse(rawValue));
    } catch (error) {
      return {};
    }
  };

  const loadPersonalReflections = () => {
    try {
      state.personalReflections = parsePersonalReflections(localStorage.getItem(PERSONAL_REFLECTIONS_KEY));
      state.reflectionStorageAvailable = true;
    } catch (error) {
      state.personalReflections = {};
      state.reflectionStorageAvailable = false;
    }
  };

  const persistPersonalReflections = () => {
    try {
      if (reflectionEntries().length === 0) {
        localStorage.removeItem(PERSONAL_REFLECTIONS_KEY);
      } else {
        localStorage.setItem(PERSONAL_REFLECTIONS_KEY, JSON.stringify(state.personalReflections));
      }
      state.reflectionStorageAvailable = true;
      return true;
    } catch (error) {
      state.reflectionStorageAvailable = false;
      return false;
    }
  };

  const keepAfterStorageFailure = (hasStoredRecord, wasAvailable) => {
    try {
      return hasStoredRecord();
    } catch {
      return wasAvailable;
    }
  };

  const openTrackInLibrary = (trackId) => {
    const track = state.tracks.find((item) => item.id === trackId);
    if (!track) return;
    if (track.id !== state.selectedId || activeLocalPlayer()?.hidden) selectTrack(track.id);
    setActiveView("library", { historyMode: "push", focus: true });
  };

  const createPersonalTrackButton = (track) => {
    const row = document.createElement("div");
    row.className = "personal-track-row";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "personal-track-button";
    button.dataset.personalTrackId = track.id;

    const number = document.createElement("span");
    number.className = "personal-track-number";
    number.textContent = `TRACK ${track.id}`;
    const title = document.createElement("span");
    title.className = "personal-track-title";
    title.textContent = track.title;
    button.append(number, title);

    button.addEventListener("click", () => openTrackInLibrary(track.id));

    const recordButton = document.createElement("button");
    recordButton.type = "button";
    recordButton.className = "personal-track-record-button";
    recordButton.textContent = state.personalReflections[track.id] ? "한 줄 보기" : "한 줄 쓰기";
    recordButton.setAttribute("aria-label", `${recordButton.textContent}: 〈${track.title}〉`);
    recordButton.addEventListener("click", () => requestJournalTrackSelection(track.id, { focus: true }));

    row.append(button, recordButton);
    return row;
  };

  const renderPersonalTrackList = (container, ids, emptyMessage) => {
    const tracks = ids
      .map((id) => state.tracks.find((track) => track.id === id))
      .filter(Boolean);
    if (tracks.length > 0) {
      container.replaceChildren(...tracks.map(createPersonalTrackButton));
      return;
    }
    const empty = document.createElement("p");
    empty.className = "personal-empty";
    empty.textContent = emptyMessage;
    container.replaceChildren(empty);
  };

  const updateReflectionCharacterCount = () => {
    const count = elements.journalReflectionInput.value.length;
    text(elements.journalReflectionCharacterCount, `${count}/${REFLECTION_CHARACTER_LIMIT}`);
  };

  const syncJournalEditorActions = () => {
    const hasReflection = Boolean(state.personalReflections[journalEditorTrackId]);
    elements.deleteJournalReflection.disabled = !hasReflection;
    text(elements.saveJournalReflection, hasReflection ? "한 줄 고쳐 저장하기" : "한 줄 저장하기");
  };

  const focusJournalEditor = () => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    elements.journalReflectionInput.scrollIntoView({ block: "center", behavior: reducedMotion ? "instant" : "smooth" });
    elements.journalReflectionInput.focus({ preventScroll: true });
  };

  const focusJournalManagement = () => {
    elements.journalManagementHeading.scrollIntoView({ block: "nearest", behavior: "instant" });
    focusTemporarily(elements.journalManagementHeading);
  };

  const selectJournalTrack = (trackId, options = {}) => {
    const track = state.tracks.find((item) => item.id === trackId) || state.tracks[0];
    if (!track) return;
    journalEditorTrackId = track.id;
    journalEditorDirty = false;
    elements.journalTrackSelect.value = track.id;
    text(elements.journalTrackQuestion, track.question);
    const reflection = state.personalReflections[track.id]?.text || "";
    elements.journalReflectionInput.value = reflection;
    elements.journalReflectionInput.setCustomValidity("");
    syncJournalEditorActions();
    setRecordStatus(elements.journalEditorStatus, "");
    updateReflectionCharacterCount();
    if (options.focus) focusJournalEditor();
  };

  const requestJournalTrackSelection = (trackId, options = {}) => {
    if (journalEditorDirty && trackId === journalEditorTrackId) {
      if (options.focus) focusJournalEditor();
      return true;
    }
    if (
      journalEditorDirty &&
      journalEditorTrackId &&
      !window.confirm("저장하지 않은 한 줄이 있습니다. 다른 노래로 이동할까요?")
    ) {
      elements.journalTrackSelect.value = journalEditorTrackId;
      return false;
    }
    selectJournalTrack(trackId, options);
    return true;
  };

  const initializeJournalEditor = () => {
    const options = state.tracks.map((track) => {
      const option = document.createElement("option");
      option.value = track.id;
      option.textContent = `${track.id}. ${track.title}`;
      return option;
    });
    elements.journalTrackSelect.replaceChildren(...options);
    selectJournalTrack(state.selectedId || state.tracks[0]?.id);
  };

  const reflectionDateLabel = (value) => {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "저장 날짜 확인 불가";
    return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" }).format(parsed);
  };

  const createJournalReflectionCard = ({ track, reflection }) => {
    const article = document.createElement("article");
    article.className = "journal-reflection-card";

    const header = document.createElement("div");
    header.className = "journal-reflection-card-header";
    const headingGroup = document.createElement("div");
    const number = document.createElement("span");
    number.textContent = `TRACK ${track.id}`;
    const heading = document.createElement("h4");
    heading.textContent = track.title;
    headingGroup.append(number, heading);
    const savedAt = document.createElement("time");
    if (reflection.updatedAt) savedAt.dateTime = reflection.updatedAt;
    savedAt.textContent = reflectionDateLabel(reflection.updatedAt);
    header.append(headingGroup, savedAt);

    const quote = document.createElement("blockquote");
    quote.textContent = reflection.text;

    const actions = document.createElement("div");
    actions.className = "journal-reflection-card-actions";
    const libraryButton = document.createElement("button");
    libraryButton.type = "button";
    libraryButton.textContent = "보관함에서 보기";
    libraryButton.addEventListener("click", () => openTrackInLibrary(track.id));
    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.textContent = "한 줄 고치기";
    editButton.addEventListener("click", () => requestJournalTrackSelection(track.id, { focus: true }));
    actions.append(libraryButton, editButton);

    article.append(header, quote, actions);
    return article;
  };

  const renderJournalReflections = () => {
    const entries = reflectionEntries();
    if (entries.length === 0) {
      const empty = document.createElement("p");
      empty.className = "personal-empty journal-reflection-empty";
      empty.textContent = "아직 남긴 문장이 없습니다. 마음에 남은 곡을 골라 첫 문장을 적어 보세요.";
      elements.journalReflectionList.replaceChildren(empty);
      return;
    }
    elements.journalReflectionList.replaceChildren(...entries.map(createJournalReflectionCard));
  };

  const saveJournalReflection = () => {
    const track = state.tracks.find((item) => item.id === elements.journalTrackSelect.value);
    if (!track) return;
    const reflectionText = elements.journalReflectionInput.value.replace(/\s+/g, " ").trim();
    if (!reflectionText) {
      elements.journalReflectionInput.setCustomValidity("남기고 싶은 문장을 입력해 주세요.");
      elements.journalReflectionInput.reportValidity();
      return;
    }
    elements.journalReflectionInput.setCustomValidity("");
    state.personalReflections[track.id] = {
      text: reflectionText.slice(0, REFLECTION_CHARACTER_LIMIT),
      updatedAt: new Date().toISOString(),
    };
    const saved = persistPersonalReflections();
    renderPersonalLibrary();
    selectJournalTrack(track.id);
    showJournalActionStatus(
      elements.journalEditorStatus,
      saved
        ? `〈${track.title}〉에 남긴 한 줄을 이 브라우저에 저장했습니다.`
        : `〈${track.title}〉의 한 줄을 이 화면에만 남겼습니다. 페이지를 닫으면 사라질 수 있습니다.`,
      saved ? "notice" : "warning",
    );
  };

  const deleteJournalReflection = () => {
    const track = state.tracks.find((item) => item.id === elements.journalTrackSelect.value);
    if (!track) return;
    const reflection = state.personalReflections[track.id];
    if (!reflection) return;
    if (!window.confirm(`〈${track.title}〉에 남긴 한 줄을 이 기기에서 지울까요?`)) return;
    const wasAvailable = state.reflectionStorageAvailable;
    delete state.personalReflections[track.id];
    const deleted = persistPersonalReflections();
    const keep = !deleted && keepAfterStorageFailure(
      () => Boolean(parsePersonalReflections(localStorage.getItem(PERSONAL_REFLECTIONS_KEY))[track.id]),
      wasAvailable,
    );
    if (keep) state.personalReflections[track.id] = reflection;
    renderPersonalLibrary();
    if (!keep) selectJournalTrack(track.id, { focus: true });
    showJournalActionStatus(
      elements.journalEditorStatus,
      deleted
        ? `〈${track.title}〉에 남긴 한 줄을 지웠습니다.`
        : keep
          ? "한 줄을 지우지 못했습니다. 목록에서 다시 열 수 있습니다."
          : "이 화면에서 한 줄을 지웠습니다. 브라우저 저장소의 삭제 결과는 확인할 수 없습니다.",
      deleted ? "notice" : "warning",
    );
  };

  const markdownTrackList = (ids, emptyMessage) => {
    const lines = ids
      .map((id) => state.tracks.find((track) => track.id === id))
      .filter(Boolean)
      .map((track) => `- ${track.id}. 〈${track.title}〉 — ${track.author} 《${track.book}》`);
    return lines.length > 0 ? lines : [`- ${emptyMessage}`];
  };

  const exportJournalMarkdown = () => {
    if (personalRecordsAreEmpty()) return;
    const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
    const lines = [
      "# 나만의 노래 기록",
      "",
      `- 내보낸 날짜: ${today}`,
      "- 저장 범위: 이 브라우저의 개인 감상 기록",
      "",
      "## 마음에 담은 노래",
      "",
      ...markdownTrackList(state.personalLibrary.favorites, "아직 마음에 담은 노래가 없습니다."),
      "",
      "## 최근 들은 노래",
      "",
      ...markdownTrackList(state.personalLibrary.recent, "아직 최근 들은 노래가 없습니다."),
      "",
      "## 내가 남긴 한 줄",
      "",
    ];
    const entries = reflectionEntries();
    if (entries.length === 0) {
      lines.push("아직 남긴 문장이 없습니다.");
    } else {
      for (const { track, reflection } of entries) {
        const quote = reflection.text.split(/\r?\n/).map((line) => `> ${line}`);
        lines.push(`### ${track.id}. ${track.title}`, "", ...quote, "", `- 마지막 저장: ${reflectionDateLabel(reflection.updatedAt)}`, "");
      }
    }
    const blob = new Blob([`${lines.join("\n")}\n`], { type: "text/markdown;charset=utf-8" });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `나만의-노래-기록-${today}.md`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    showJournalActionStatus(elements.journalManagementStatus, "나의 노래 기록을 Markdown 파일로 내보냈습니다.");
  };

  const syncFavoriteButtons = () => {
    const favoriteIds = new Set(state.personalLibrary.favorites);
    for (const favoriteButton of document.querySelectorAll("[data-favorite-track]")) {
      const track = state.tracks.find((item) => item.id === favoriteButton.dataset.favoriteTrack);
      if (!track) continue;
      const isFavorite = favoriteIds.has(track.id);
      favoriteButton.setAttribute("aria-pressed", isFavorite ? "true" : "false");
      favoriteButton.title = isFavorite ? "마음에서 빼기" : "마음에 담기";
    }
  };

  const renderPersonalLibrary = ({ recentOnly = false } = {}) => {
    if (!recentOnly) {
      renderPersonalTrackList(
        elements.favoriteTrackList,
        state.personalLibrary.favorites,
        "아직 마음에 담은 노래가 없습니다.",
      );
      renderJournalReflections();
      syncFavoriteButtons();
    }
    renderPersonalTrackList(
      elements.recentTrackList,
      state.personalLibrary.recent,
      "노래를 재생하면 최근 들은 순서로 표시됩니다.",
    );
    const reflectionCount = reflectionEntries().length;
    text(elements.favoriteTrackCount, `${state.personalLibrary.favorites.length}곡`);
    text(elements.recentTrackCount, `${state.personalLibrary.recent.length}곡`);
    text(elements.journalFavoriteCount, `${state.personalLibrary.favorites.length}곡`);
    text(elements.journalRecentCount, `${state.personalLibrary.recent.length}곡`);
    text(elements.journalReflectionCount, `${reflectionCount}개`);
    setRecordStatus(
      elements.libraryJournalStatus,
      `마음에 담은 노래 ${state.personalLibrary.favorites.length}곡 · 최근 들은 노래 ${state.personalLibrary.recent.length}곡 · 남긴 한 줄 ${reflectionCount}개`,
    );
    elements.clearPersonalLibraryButton.disabled = personalRecordsAreEmpty();
    elements.exportJournalButton.disabled = personalRecordsAreEmpty();
  };

  const toggleFavorite = (trackId) => {
    const track = state.tracks.find((item) => item.id === trackId);
    if (!track) return;
    const wasFavorite = state.personalLibrary.favorites.includes(track.id);
    state.personalLibrary.favorites = wasFavorite
      ? state.personalLibrary.favorites.filter((id) => id !== track.id)
      : [track.id, ...state.personalLibrary.favorites];
    const saved = persistPersonalLibrary();
    renderPersonalLibrary();
    const action = wasFavorite ? "마음에서 뺐습니다" : "마음에 담았습니다";
    setPersonalLibraryStatus(
      saved
        ? `〈${track.title}〉: ${action}.`
        : `〈${track.title}〉: 현재 화면에서 ${action}. 브라우저 설정 때문에 다음 방문에는 유지되지 않을 수 있습니다.`,
      saved ? "notice" : "warning",
    );
  };

  const recordRecentTrack = (trackId) => {
    const track = state.tracks.find((item) => item.id === trackId);
    if (!track) return;
    const recent = [track.id, ...state.personalLibrary.recent.filter((id) => id !== track.id)]
      .slice(0, RECENT_TRACK_LIMIT);
    if (recent.every((id, index) => id === state.personalLibrary.recent[index])) return;
    state.personalLibrary.recent = recent;
    const saved = persistPersonalLibrary();
    renderPersonalLibrary({ recentOnly: true });
    if (!saved) {
      setPersonalLibraryStatus(
        "브라우저 설정 때문에 최근 들은 노래를 이 기기에 저장하지 못했습니다. 현재 화면에서만 유지됩니다.",
        "warning",
      );
    }
  };

  const clearPersonalLibrary = () => {
    const previousLibrary = state.personalLibrary;
    const previousReflections = state.personalReflections;
    const couldReadLibrary = state.personalStorageAvailable;
    const couldReadReflections = state.reflectionStorageAvailable;
    state.personalLibrary = emptyPersonalLibrary();
    state.personalReflections = {};
    const libraryCleared = persistPersonalLibrary();
    const reflectionsCleared = persistPersonalReflections();
    if (!libraryCleared && keepAfterStorageFailure(() => localStorage.getItem(PERSONAL_LIBRARY_KEY) !== null, couldReadLibrary)) {
      state.personalLibrary = previousLibrary;
    }
    if (!reflectionsCleared && keepAfterStorageFailure(() => localStorage.getItem(PERSONAL_REFLECTIONS_KEY) !== null, couldReadReflections)) {
      state.personalReflections = previousReflections;
    }
    renderPersonalLibrary();
    if (!journalEditorDirty) selectJournalTrack(elements.journalTrackSelect.value || state.selectedId);
    else syncJournalEditorActions();
    const cleared = libraryCleared && reflectionsCleared;
    showJournalActionStatus(
      elements.journalManagementStatus,
      cleared
        ? "이 기기의 마음에 담은 노래, 최근 들은 노래와 한 줄 기록을 모두 지웠습니다."
        : personalRecordsAreEmpty()
          ? "이 화면의 기록을 지웠습니다. 브라우저 저장소의 삭제 결과는 확인할 수 없습니다."
          : "지우지 못한 기록이 있습니다. 목록에서 확인해 주세요.",
      cleared ? "notice" : "warning",
    );
  };

  const openClearPersonalLibraryDialog = () => {
    if (elements.clearPersonalLibraryButton.disabled) return;
    if (typeof elements.clearPersonalLibraryDialog.showModal === "function") {
      elements.clearPersonalLibraryDialog.showModal();
      elements.cancelClearPersonalLibrary.focus();
      return;
    }
    if (window.confirm("마음에 담은 노래, 최근 들은 노래와 한 줄 기록을 이 기기에서 모두 지울까요?")) {
      clearPersonalLibrary();
      focusJournalManagement();
    }
  };

  const syncPersonalLibraryFromStorage = (event) => {
    if (state.tracks.length === 0 || event.storageArea !== window.localStorage) return;
    let reflectionConflict = false;
    if (event.key === null) {
      const previousText = state.personalReflections[journalEditorTrackId]?.text || "";
      state.personalLibrary = emptyPersonalLibrary();
      state.personalReflections = {};
      reflectionConflict = journalEditorDirty && Boolean(previousText);
      state.personalStorageAvailable = true;
      state.reflectionStorageAvailable = true;
      if (!journalEditorDirty) {
        selectJournalTrack(elements.journalTrackSelect.value || state.selectedId);
      } else syncJournalEditorActions();
    } else if (event.key === PERSONAL_LIBRARY_KEY) {
      state.personalLibrary = parsePersonalLibrary(event.newValue);
      state.personalStorageAvailable = true;
    } else if (event.key === PERSONAL_REFLECTIONS_KEY) {
      const previousText = state.personalReflections[journalEditorTrackId]?.text || "";
      state.personalReflections = parsePersonalReflections(event.newValue);
      const nextText = state.personalReflections[journalEditorTrackId]?.text || "";
      reflectionConflict = journalEditorDirty && previousText !== nextText;
      state.reflectionStorageAvailable = true;
      if (!journalEditorDirty) {
        selectJournalTrack(elements.journalTrackSelect.value || state.selectedId);
      } else syncJournalEditorActions();
    } else {
      return;
    }
    renderPersonalLibrary();
    if (journalEditorDirty) {
      showJournalActionStatus(
        elements.journalEditorStatus,
        reflectionConflict
          ? "다른 탭에서 같은 곡의 한 줄이 바뀌었습니다. 지금 문장을 저장하면 다른 탭의 문장을 덮어씁니다."
          : "다른 탭의 변경을 목록에 반영했습니다. 입력 중인 문장은 계속 편집할 수 있습니다.",
        reflectionConflict ? "warning" : "notice",
      );
    } else {
      setPersonalLibraryStatus("다른 탭에서 바뀐 노래 기록을 반영했습니다.");
    }
  };

  const normalizeView = (value) => (Object.hasOwn(VIEW_LABELS, value) ? value : "home");

  const isPlainLinkClick = (event) =>
    event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

  const viewFromLocation = () => {
    const url = new URL(window.location.href);
    const requested = url.searchParams.get("view");
    if (requested && Object.hasOwn(VIEW_LABELS, requested)) return requested;
    const legacyViews = {
      "#library": "library",
      "#listen": "library",
      "#interpretation": "meaning",
      "#about": "about",
      "#top": "home",
    };
    if (Object.hasOwn(legacyViews, url.hash)) return legacyViews[url.hash];
    if (EDITORIAL_SECTION_HASHES.has(url.hash)) return "meaning";
    return url.searchParams.has("track") ? "library" : "home";
  };

  const setMetaContent = (selector, value) => {
    document.querySelector(selector)?.setAttribute("content", value);
  };

  const updateDocumentTitle = () => {
    const track = selectedTrack();
    const viewUrl = new URL("./", window.location.href);
    let documentTitle = "책이 노래가 될 때";
    let socialTitle = documentTitle;
    let description = "책을 요약하지 않습니다. 한 권이 남긴 질문을 노래합니다.";
    let socialUrl = viewUrl.href;

    if (state.activeView === "library") {
      documentTitle = "음악 보관함 | 책이 노래가 될 때";
      socialTitle = documentTitle;
      description = "책이 남긴 질문을 노래로 만나는 이정주의 음악 보관함";
      viewUrl.searchParams.set("view", "library");
      socialUrl = viewUrl.href;
    } else if (state.activeView === "journal") {
      documentTitle = "나의 기록 | 책이 노래가 될 때";
      socialTitle = documentTitle;
      description = "마음에 담은 노래와 나만의 한 줄을 이 브라우저에 기록하는 개인 감상 공간";
      viewUrl.searchParams.set("view", "journal");
      socialUrl = viewUrl.href;
    } else if (state.activeView === "meaning") {
      documentTitle = `${track ? `${track.title} · ` : ""}가사와 의미 | 책이 노래가 될 때`;
      socialTitle = track ? `${track.title} | 책이 노래가 될 때` : documentTitle;
      description = track?.question || "한 곡의 생활 장면과 책이 남긴 질문을 가사와 해석으로 만나 보세요.";
      socialUrl = track ? shareUrlForTrack(track) : viewUrl.href;
    } else if (state.activeView === "about") {
      documentTitle = "프로젝트 소개 | 책이 노래가 될 때";
      socialTitle = documentTitle;
      description = "한 권이 남긴 질문을 생활의 언어와 노래로 기록하는 사유음악실";
      viewUrl.searchParams.set("view", "about");
      socialUrl = viewUrl.href;
    }

    document.title = documentTitle;
    setMetaContent('meta[name="description"]', description);
    setMetaContent('meta[property="og:title"]', socialTitle);
    setMetaContent('meta[property="og:description"]', description);
    setMetaContent('meta[property="og:url"]', socialUrl);
    setMetaContent('meta[name="twitter:title"]', socialTitle);
    setMetaContent('meta[name="twitter:description"]', description);
  };

  const updateViewUrl = (view, mode) => {
    const url = new URL(window.location.href);
    const preserveEditorialHash = view === "meaning" && EDITORIAL_SECTION_HASHES.has(url.hash);
    url.searchParams.set("view", view);
    if (state.selectedId) url.searchParams.set("track", state.selectedId);
    if (!preserveEditorialHash) url.hash = "";
    if (url.href !== window.location.href) {
      window.history[mode === "push" ? "pushState" : "replaceState"](null, "", url);
    }
  };

  const selectTrackFromLocation = () => {
    const requested = new URL(window.location.href).searchParams.get("track");
    const normalized = normalizeRequestedTrackId(requested);
    const track = state.tracks.find((item) => item.id === normalized) || state.tracks[0];
    if (!track) return;
    if (track.id !== state.selectedId) selectTrack(track.id);
    if (requested !== null && requested !== track.id) updateViewUrl(state.activeView, "replace");
  };

  const focusTemporarily = (element) => {
    if (!element) return;
    if (!element.hasAttribute("tabindex")) {
      element.tabIndex = -1;
      element.addEventListener("blur", () => element.removeAttribute("tabindex"), { once: true });
    }
    element.focus({ preventScroll: true });
  };

  const focusViewHeading = (view) => {
    const panel = elements.viewPanels.find((item) => item.dataset.viewPanel === view && !item.hidden);
    focusTemporarily(panel?.querySelector("h1, h2"));
  };

  const restoreEditorialSectionFromLocation = async () => {
    if (state.activeView !== "meaning" || !EDITORIAL_SECTION_HASHES.has(window.location.hash)) return false;
    const hash = window.location.hash;
    const target = document.querySelector(hash);
    if (!target || target.closest("[hidden]")) return false;
    const isCurrentSection = () => state.activeView === "meaning" && window.location.hash === hash;
    const nextLayout = () => new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    const alignToTarget = () => {
      updateHeaderDensity();
      updateHeaderMetrics();
      const headerHeight = Math.ceil(elements.siteHeader.getBoundingClientRect().height);
      const targetTop = target.getBoundingClientRect().top + window.scrollY - headerHeight - 24;
      window.scrollTo({ top: Math.max(0, targetTop), left: 0, behavior: "instant" });
    };
    await nextLayout();
    if (!isCurrentSection()) return false;
    alignToTarget();
    await nextLayout();
    if (!isCurrentSection()) return false;
    alignToTarget();
    focusTemporarily(target.querySelector("h1, h2, h3"));
    return true;
  };

  const updateHeaderDensity = () => {
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    const condensed = elements.siteHeader.dataset.condensed === "true";
    const next = mobile && (condensed ? window.scrollY > 24 : window.scrollY > 72);
    elements.siteHeader.dataset.condensed = next ? "true" : "false";
  };

  const updateHeaderMetrics = () => {
    const height = Math.ceil(elements.siteHeader.getBoundingClientRect().height);
    document.documentElement.style.setProperty("--site-header-height", `${height}px`);
  };

  const bindResponsiveHeader = () => {
    let scheduled = false;
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(() => {
        updateHeaderDensity();
        updateHeaderMetrics();
        scheduled = false;
      });
    };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(schedule).observe(elements.siteHeader);
    }
    updateHeaderDensity();
    updateHeaderMetrics();
  };

  const setActiveView = (value, options = {}) => {
    const view = normalizeView(value);
    state.activeView = view;
    document.body.dataset.view = view;
    for (const panel of elements.viewPanels) panel.hidden = panel.dataset.viewPanel !== view;
    for (const link of elements.viewLinks) {
      if (link.dataset.viewLink === view) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (options.historyMode) updateViewUrl(view, options.historyMode);
    updateDocumentTitle();
    if (options.announce !== false) text(elements.viewStatus, `${VIEW_LABELS[view]} 화면을 열었습니다.`);
    if (options.resetScroll !== false) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    if (options.focus) window.requestAnimationFrame(() => focusViewHeading(view));
  };

  const bindViewNavigation = () => {
    window.history.scrollRestoration = "manual";
    elements.skipLink.addEventListener("click", (event) => {
      if (!isPlainLinkClick(event)) return;
      event.preventDefault();
      elements.mainContent.scrollIntoView({ block: "start", behavior: "instant" });
      elements.mainContent.focus({ preventScroll: true });
    });
    for (const link of elements.viewLinks) {
      link.addEventListener("click", (event) => {
        if (!isPlainLinkClick(event)) return;
        event.preventDefault();
        setActiveView(link.dataset.viewLink, { historyMode: "push", focus: true });
      });
    }
    window.addEventListener("popstate", async () => {
      const view = viewFromLocation();
      const restoreEditorialSection = view === "meaning" && EDITORIAL_SECTION_HASHES.has(window.location.hash);
      setActiveView(view, { focus: !restoreEditorialSection, resetScroll: !restoreEditorialSection });
      selectTrackFromLocation();
      if (view === "journal" && !journalEditorDirty && state.selectedId) selectJournalTrack(state.selectedId);
      if (restoreEditorialSection) await restoreEditorialSectionFromLocation();
    });
  };

  const mediaFor = (trackId) => {
    const item = state.media[trackId] || {};
    return {
      audio: typeof item.audio === "string" ? item.audio.trim() : typeof item.mp4 === "string" ? item.mp4.trim() : "",
      video: typeof item.video === "string" ? item.video.trim() : "",
      youtube: typeof item.youtube === "string" ? item.youtube.trim() : "",
    };
  };

  const mediaStatus = (trackId) => {
    const media = mediaFor(trackId);
    const hasVideo = Boolean(media.video || media.youtube);
    if (media.audio && hasVideo) return { key: "both", label: "음원·영상" };
    if (media.audio) return { key: "audio", label: "보관 음원" };
    if (hasVideo) return { key: "video", label: "영상" };
    return { key: "pending", label: "준비 중" };
  };

  const audioTracks = () => state.tracks.filter((track) => Boolean(mediaFor(track.id).audio));

  const activeLocalPlayer = () => {
    if (state.mediaMode === "audio") return elements.mainPlayer;
    if (state.mediaMode === "video") return elements.videoPlayer;
    return null;
  };

  const isActiveLocalPlayer = (player) =>
    player === activeLocalPlayer() && !player.hidden && player.hasAttribute("src");

  const fetchPlayCountData = async (options = {}) => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), PLAY_REQUEST_TIMEOUT);
    try {
      const response = await fetch(PLAY_COUNTS_ENDPOINT, {
        headers: { Accept: "application/json" },
        ...options,
        cache: "no-store",
        credentials: "omit",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("play-count-request-failed");
      return await response.json();
    } finally {
      window.clearTimeout(timeout);
    }
  };

  const isValidPlayCount = (value) => Number.isSafeInteger(value) && value >= 0;

  const rememberPlayCount = (trackId, value) => {
    state.playCounts[trackId] = Math.max(state.playCounts[trackId] ?? 0, value);
    state.playCountsStatus = "ready";
  };

  const loadPlayCounts = async () => {
    try {
      const payload = await fetchPlayCountData();
      const counts = payload?.counts;
      if (!counts || typeof counts !== "object" || Array.isArray(counts)) throw new Error("invalid-play-counts");
      for (const track of state.tracks) {
        const value = counts[track.id];
        if (isValidPlayCount(value)) rememberPlayCount(track.id, value);
      }
    } catch {
      // 조회가 실패해도 이 페이지에서 확인한 횟수는 계속 표시한다.
    }
    if (state.playCountsStatus === "loading") state.playCountsStatus = "unavailable";
    updatePlayCountViews();
  };

  const createEventId = () => {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const value = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
  };

  const resetPlaybackQualification = () => {
    if (playbackQualification?.retryTimer) window.clearTimeout(playbackQualification.retryTimer);
    playbackQualification = null;
  };

  const beginPlaybackQualification = (player) => {
    resetPlaybackQualification();
    playbackQualification = {
      trackId: state.selectedId,
      player,
      eventId: createEventId(),
      playedSeconds: 0,
      lastMediaTime: Number(player.currentTime) || 0,
      counted: false,
      sending: false,
      retryTimer: null,
      retriesExhausted: false,
      finished: false,
    };
    return playbackQualification;
  };

  const qualificationFor = (player) => {
    const restartAfterCount =
      !state.repeatOne &&
      playbackQualification?.counted &&
      playbackQualification.trackId === state.selectedId &&
      playbackQualification.player === player &&
      player.currentTime < 1 &&
      playbackQualification.lastMediaTime > player.currentTime + 1;
    if (
      !playbackQualification ||
      playbackQualification.trackId !== state.selectedId ||
      playbackQualification.player !== player ||
      playbackQualification.finished ||
      restartAfterCount
    ) {
      return beginPlaybackQualification(player);
    }
    return playbackQualification;
  };

  const recordQualifiedPlay = async (session, attempt = 0) => {
    if (session !== playbackQualification || session.counted || session.sending || session.retriesExhausted) return;
    session.sending = true;
    try {
      const payload = await fetchPlayCountData({
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          trackId: session.trackId,
          eventId: session.eventId,
          playedSeconds: Math.max(PLAY_QUALIFICATION_SECONDS, Math.floor(session.playedSeconds)),
        }),
      });
      const value = payload?.playCount;
      if (payload?.trackId !== session.trackId || !isValidPlayCount(value)) {
        throw new Error("invalid-play-count-response");
      }
      session.counted = true;
      rememberPlayCount(session.trackId, value);
      updatePlayCountViews();
    } catch {
      if (session !== playbackQualification) return;
      if (attempt >= PLAY_RETRY_DELAYS.length) {
        session.retriesExhausted = true;
        return;
      }
      session.retryTimer = window.setTimeout(() => {
        session.retryTimer = null;
        recordQualifiedPlay(session, attempt + 1);
      }, PLAY_RETRY_DELAYS[attempt]);
    } finally {
      session.sending = false;
    }
  };

  const updatePlaybackQualification = (player) => {
    if (player.paused || player.seeking || !state.selectedId) return;
    const session = qualificationFor(player);
    const currentTime = Number(player.currentTime) || 0;
    const delta = currentTime - session.lastMediaTime;
    session.lastMediaTime = currentTime;
    if (delta > 0 && delta <= 4) session.playedSeconds += delta;
    if (
      session.playedSeconds >= PLAY_QUALIFICATION_SECONDS &&
      !session.counted &&
      !session.sending &&
      !session.retryTimer &&
      !session.retriesExhausted
    ) {
      recordQualifiedPlay(session);
    }
  };

  const playlistIsActive = () =>
    Boolean(state.playlistMode) &&
    state.playlistIndex >= 0 &&
    state.playlistIndex < state.playlistQueue.length;

  const syncRepeatOneToPlayers = () => {
    const activePlayer = activeLocalPlayer();
    for (const player of [elements.mainPlayer, elements.videoPlayer]) {
      player.loop = Boolean(
        state.repeatOne &&
        player === activePlayer &&
        !player.hidden &&
        player.hasAttribute("src"),
      );
    }
  };

  const setRepeatOneState = (enabled) => {
    state.repeatOne = Boolean(enabled);
    syncRepeatOneToPlayers();
  };

  const playlistLabel = () => (state.playlistMode === "shuffle" ? "랜덤 노래 재생" : "연속 재생");

  const shuffleIds = (ids) => {
    const shuffled = [...ids];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }
    if (shuffled.length > 1 && shuffled.every((id, index) => id === ids[index])) {
      [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
    }
    return shuffled;
  };

  const setHeaderPlaybackStatus = (label, playbackState = "idle", accessibleLabel = label) => {
    text(elements.playlistStatus, label);
    elements.playlistStatus.dataset.playbackState = playbackState;
    elements.playlistStatus.title = accessibleLabel;
    elements.playlistStatus.setAttribute("aria-label", accessibleLabel);
  };

  const setPlaybackToggle = (action, visibleLabel, accessibleLabel, disabled = false) => {
    elements.playbackToggleButton.dataset.action = action;
    elements.playbackToggleButton.disabled = disabled;
    elements.playbackToggleButton.setAttribute("aria-label", accessibleLabel);
    elements.playbackToggleButton.title = accessibleLabel;
    text(elements.playbackToggleLabel, visibleLabel);
    elements.playbackPauseIcon.toggleAttribute("hidden", action !== "pause");
    elements.playbackPlayIcon.toggleAttribute("hidden", action === "pause");
  };

  const updatePlaybackToggle = () => {
    const track = selectedTrack();
    const player = activeLocalPlayer();
    const controllable = track && player && isActiveLocalPlayer(player);
    if (!controllable) {
      setPlaybackToggle("unavailable", "재생 제어", "재생할 수 있는 보관 음원이 선택되지 않았습니다", true);
      return;
    }
    const title = `〈${track.title}〉`;
    if (!player.paused && !player.ended) {
      setPlaybackToggle("pause", "일시정지", `${title} 일시정지`);
      return;
    }
    if (player.ended) {
      setPlaybackToggle("replay", "다시 재생", `${title} 처음부터 다시 재생`);
      return;
    }
    if (player.currentTime > 0) {
      setPlaybackToggle("resume", "이어서 재생", `${title} 이어서 재생`);
      return;
    }
    setPlaybackToggle("play", "재생", `${title} 재생`);
  };

  const updateRepeatOneButton = () => {
    const track = selectedTrack();
    const player = activeLocalPlayer();
    const controllable = track && player && isActiveLocalPlayer(player);
    const pressed = state.repeatOne;
    elements.repeatOneButton.disabled = !controllable;
    elements.repeatOneButton.setAttribute("aria-pressed", pressed ? "true" : "false");
    const label = controllable
      ? `〈${track.title}〉 한 곡 반복`
      : "반복할 수 있는 보관 음원이 선택되지 않았습니다";
    elements.repeatOneButton.setAttribute("aria-label", label);
    elements.repeatOneButton.title = controllable ? `${label} ${pressed ? "끄기" : "켜기"}` : label;
  };

  const updatePlaylistControls = (message = "") => {
    const available = audioTracks();
    const disabled = available.length === 0;
    elements.shuffleButton.disabled = disabled;
    elements.shuffleButton.setAttribute("aria-pressed", state.playlistMode === "shuffle" ? "true" : "false");
    elements.shuffleButton.setAttribute("aria-label", `랜덤 재생: 현재 재생 가능한 보관 음원 ${available.length}곡을 중복 없이 무작위 순서로 재생`);
    updateRepeatOneButton();
    updatePlaybackToggle();
    syncTrackRowStates();

    if (message) {
      setHeaderPlaybackStatus(message, "notice");
      return;
    }
    const track = selectedTrack();
    if (!track) {
      setHeaderPlaybackStatus(
        disabled ? "재생 가능한 노래가 없습니다" : "재생 가능한 노래 확인 중",
        disabled ? "pending" : "idle",
      );
      return;
    }
    const title = `〈${track.title}〉`;
    const playlistContext = playlistIsActive()
      ? `${playlistLabel()} ${state.playlistIndex + 1}/${state.playlistQueue.length}. `
      : "";
    const repeatContext = state.repeatOne ? "한 곡 반복 켜짐. " : "";
    if (mediaStatus(track.id).key === "pending") {
      setHeaderPlaybackStatus(`음원 준비 중 · ${title}`, "pending", `${title} 음원을 준비하고 있습니다.`);
      return;
    }
    const localPlayer = activeLocalPlayer();
    if (localPlayer && !localPlayer.hidden) {
      if (!localPlayer.paused && !localPlayer.ended) {
        setHeaderPlaybackStatus(
          `재생 중 · ${title}`,
          "playing",
          `${playlistContext}${repeatContext}현재 재생 중인 노래는 ${title}입니다.`,
        );
        return;
      }
      if (localPlayer.ended) {
        setHeaderPlaybackStatus(`재생 완료 · ${title}`, "complete", `${repeatContext}${title} 재생이 끝났습니다.`);
        return;
      }
      if (localPlayer.currentTime > 0) {
        setHeaderPlaybackStatus(`일시정지 · ${title}`, "paused", `${repeatContext}${title} 재생이 일시정지되었습니다.`);
        return;
      }
      setHeaderPlaybackStatus(`재생 대기 · ${title}`, "ready", `${repeatContext}재생할 수 있는 노래는 ${title}입니다.`);
      return;
    }
    if (state.mediaMode === "pending") {
      setHeaderPlaybackStatus(`음원 준비 중 · ${title}`, "pending", `${title} 음원을 준비하고 있습니다.`);
      return;
    }
    setHeaderPlaybackStatus(`재생 대기 · ${title}`, "ready", `선택한 노래는 ${title}입니다.`);
  };

  const clearPlaylist = (message = "") => {
    state.playlistMode = null;
    state.playlistQueue = [];
    state.playlistIndex = -1;
    updatePlaylistControls(message);
  };

  const parseYoutubeId = (value) => {
    if (!value) return "";
    try {
      const url = new URL(value);
      const host = url.hostname.replace(/^www\./, "").toLowerCase();
      let id = "";
      if (host === "youtu.be") {
        id = url.pathname.split("/").filter(Boolean)[0] || "";
      } else if (["youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
        if (url.pathname === "/watch") id = url.searchParams.get("v") || "";
        if (/^\/(shorts|embed|live)\//.test(url.pathname)) id = url.pathname.split("/")[2] || "";
      }
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
    } catch {
      return "";
    }
  };

  const normalizeSearchText = (value) => value.normalize("NFC").toLocaleLowerCase("ko-KR");

  const matchesFilter = (track) => {
    const media = mediaFor(track.id);
    const available = Boolean(media.audio || media.video || media.youtube);
    const statusMatch =
      state.filter === "all" ||
      (state.filter === "available" && available) ||
      (state.filter === "audio" && Boolean(media.audio)) ||
      (state.filter === "video" && Boolean(media.video)) ||
      (state.filter === "youtube" && Boolean(media.youtube)) ||
      (state.filter === "pending" && !available);
    if (!statusMatch) return false;
    if (state.query.length === 0) return true;
    const searchable = normalizeSearchText(
      [track.id, track.title, track.book, track.author, track.question, track.message].join(" "),
    );
    return state.query.every((term) => searchable.includes(term));
  };

  const selectedTrackRowPlaybackState = () => {
    const track = selectedTrack();
    if (!track) return { key: "idle", label: "" };
    const player = activeLocalPlayer();
    if (player && !player.hidden) {
      if (!player.paused && !player.ended) return { key: "playing", label: "재생 중" };
      if (player.ended) return { key: "complete", label: "재생 완료" };
      if (player.currentTime > 0) return { key: "paused", label: "일시정지" };
    }
    return { key: "selected", label: "선택됨" };
  };

  const syncTrackRowStates = () => {
    const playbackState = selectedTrackRowPlaybackState();
    for (const row of elements.trackGrid.querySelectorAll(".track-row[data-track-id]")) {
      const selected = row.dataset.trackId === state.selectedId;
      row.setAttribute("aria-current", selected ? "true" : "false");
      const shell = row.closest(".track-row-shell");
      const stateLabel = row.querySelector("[data-track-state]");
      if (selected) {
        row.dataset.playbackState = playbackState.key;
        if (shell) {
          shell.dataset.selected = "true";
          shell.dataset.playbackState = playbackState.key;
        }
        if (stateLabel) text(stateLabel, playbackState.label);
      } else {
        row.dataset.playbackState = "idle";
        if (shell) {
          shell.dataset.selected = "false";
          shell.dataset.playbackState = "idle";
        }
        if (stateLabel) text(stateLabel, "");
      }
    }
  };

  const createTrackRow = (track) => {
    const shell = document.createElement("article");
    shell.className = "track-row-shell";
    shell.setAttribute("role", "listitem");
    shell.style.setProperty("--row-accent", track.theme.accent);
    shell.style.setProperty("--row-soft", track.theme.soft);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "track-row";
    button.dataset.trackId = track.id;
    button.setAttribute("aria-current", track.id === state.selectedId ? "true" : "false");

    const number = document.createElement("span");
    number.className = "track-row-number";
    number.textContent = track.id;

    const copy = document.createElement("span");
    copy.className = "track-row-copy";
    const title = document.createElement("span");
    title.className = "track-row-title";
    title.textContent = track.title;
    const book = document.createElement("span");
    book.className = "track-row-book";
    book.textContent = `《${track.book}》 · ${track.author}`;
    copy.append(title, book);

    const stateLabel = document.createElement("span");
    stateLabel.className = "track-row-state";
    stateLabel.dataset.trackState = "";

    button.append(number, copy, stateLabel);
    button.addEventListener("click", () => {
      if (track.id !== state.selectedId || activeLocalPlayer()?.hidden) {
        selectTrack(track.id, { historyMode: "push" });
      }
      elements.playerTitle.scrollIntoView({ block: "start", behavior: "instant" });
      focusTemporarily(elements.playerTitle);
    });

    const favoriteButton = document.createElement("button");
    favoriteButton.type = "button";
    favoriteButton.className = "track-favorite-button";
    favoriteButton.dataset.favoriteTrack = track.id;
    favoriteButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg><span class="visually-hidden" data-favorite-label></span>';
    const isFavorite = state.personalLibrary.favorites.includes(track.id);
    favoriteButton.setAttribute("aria-pressed", isFavorite ? "true" : "false");
    favoriteButton.setAttribute("aria-label", `마음에 담기: 〈${track.title}〉`);
    favoriteButton.querySelector("[data-favorite-label]").textContent = "마음에 담기";
    favoriteButton.title = isFavorite ? "마음에서 빼기" : "마음에 담기";
    favoriteButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleFavorite(track.id);
    });

    shell.append(button, favoriteButton);
    return shell;
  };

  const renderLibrary = () => {
    const visible = state.tracks.filter(matchesFilter);
    elements.trackGrid.replaceChildren(...visible.map(createTrackRow));
    syncTrackRowStates();
    elements.noResults.hidden = visible.length !== 0;
    text(elements.resultCount, `전체 ${state.tracks.length}곡 중 ${visible.length}곡`);
  };

  const applyTheme = (track) => {
    elements.playerCard.style.setProperty("--track-accent", track.theme.accent);
    elements.playerCard.style.setProperty("--track-soft", track.theme.soft);
    elements.playerCard.style.setProperty("--track-ink", track.theme.ink);
  };

  const resetPlayer = (player) => {
    player.pause();
    player.loop = false;
    player.removeAttribute("src");
    player.load();
    player.hidden = true;
  };

  const resetMedia = () => {
    resetPlayer(elements.mainPlayer);
    resetPlayer(elements.videoPlayer);
    elements.youtubeStage.replaceChildren();
    elements.youtubeStage.hidden = true;
    elements.mediaEmpty.hidden = true;
    elements.mediaStage.dataset.mediaKind = "empty";
  };

  const showEmptyMedia = (
    message = "음원을 준비하고 있습니다",
    description = "음원이 공개되면 여기서 들을 수 있습니다.",
  ) => {
    resetMedia();
    const strong = elements.mediaEmpty.querySelector("strong");
    const paragraph = elements.mediaEmpty.querySelector("p");
    strong.textContent = message;
    paragraph.textContent = description;
    elements.mediaEmpty.hidden = false;
  };

  const renderAudio = (path) => {
    resetMedia();
    if (!/^media\/[0-9]{2}(?:-[^/]+)?\.(?:mp3|mp4)$/i.test(path)) {
      showEmptyMedia("음원 연결을 확인해 주세요");
      return;
    }
    elements.mainPlayer.src = `./${path}`;
    elements.mainPlayer.hidden = false;
    elements.mediaStage.dataset.mediaKind = "audio";
    syncRepeatOneToPlayers();
  };

  const renderVideo = (path) => {
    resetMedia();
    if (!/^media\/[0-9]{2}(?:-[^/]+)?\.mp4$/i.test(path)) {
      showEmptyMedia("영상 연결을 확인해 주세요");
      return;
    }
    elements.videoPlayer.src = `./${path}`;
    elements.videoPlayer.hidden = false;
    elements.mediaStage.dataset.mediaKind = "video";
    syncRepeatOneToPlayers();
  };

  const renderYoutube = (url, track) => {
    resetMedia();
    const videoId = parseYoutubeId(url);
    if (!videoId) {
      showEmptyMedia("영상 주소를 확인해 주세요");
      return;
    }
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
    iframe.title = `${track.title} YouTube 영상`;
    iframe.loading = "lazy";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;
    elements.youtubeStage.append(iframe);
    elements.youtubeStage.hidden = false;
    elements.mediaStage.dataset.mediaKind = "youtube";
  };

  const renderMediaMode = () => {
    const track = selectedTrack();
    if (!track) return;
    const media = mediaFor(track.id);
    if (state.mediaMode === "audio" && media.audio) {
      renderAudio(media.audio);
      return;
    }
    if (state.mediaMode === "video" && media.video) {
      renderVideo(media.video);
      return;
    }
    if (state.mediaMode === "youtube" && media.youtube) {
      renderYoutube(media.youtube, track);
      return;
    }
    showEmptyMedia();
  };

  const renderSourceSwitch = (track) => {
    const media = mediaFor(track.id);
    const options = [];
    if (media.audio) options.push({ key: "audio", label: "음악만 듣기" });
    if (media.video) options.push({ key: "video", label: "영상 보기" });
    if (media.youtube) options.push({ key: "youtube", label: "YouTube" });
    elements.sourceSwitch.replaceChildren();
    elements.sourceSwitch.hidden = options.length <= 1;
    if (!options.some((option) => option.key === state.mediaMode)) {
      state.mediaMode = options[0]?.key || null;
    }
    for (const option of options) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = option.label;
      button.dataset.mediaMode = option.key;
      button.setAttribute("aria-pressed", option.key === state.mediaMode ? "true" : "false");
      button.addEventListener("click", () => {
        if (option.key === state.mediaMode && !activeLocalPlayer()?.hidden) return;
        if (playlistIsActive() && option.key !== "audio") {
          clearPlaylist();
        }
        if (state.repeatOne && !["audio", "video"].includes(option.key)) setRepeatOneState(false);
        resetPlaybackQualification();
        state.mediaMode = option.key;
        for (const choice of elements.sourceSwitch.querySelectorAll("button")) {
          choice.setAttribute("aria-pressed", choice.dataset.mediaMode === option.key ? "true" : "false");
        }
        renderMediaMode();
        updatePlaylistControls();
      });
      elements.sourceSwitch.append(button);
    }
    renderMediaMode();
  };

  const renderMeanings = (track) => {
    const entries = track.meanings.map((item, index) => {
      const entry = document.createElement("li");
      entry.className = "meaning-entry";
      const number = document.createElement("span");
      number.className = "meaning-entry-number";
      number.setAttribute("aria-hidden", "true");
      number.textContent = String(index + 1).padStart(2, "0");
      const content = document.createElement("div");
      const quote = document.createElement("blockquote");
      quote.textContent = item.lyric;
      const meaning = document.createElement("p");
      meaning.textContent = item.meaning;
      content.append(quote, meaning);
      entry.append(number, content);
      return entry;
    });
    elements.meaningGrid.replaceChildren(...entries);
  };

  const renderDetails = (track) => {
    text(elements.detailNumber, `${track.id}번째 노래`);
    text(elements.detailTitle, track.title);
    text(elements.detailSource, `${track.author} 《${track.book}》에서 시작된 노래`);
    text(elements.lyricsText, track.lyrics);
    text(elements.detailQuestion, track.question);
    text(elements.detailMessage, track.message);
    text(elements.detailNarration, track.narration);
    text(elements.detailEnding, track.endingQuestion);
    elements.editorialJournalLink.href = `?view=journal&track=${track.id}`;
    renderMeanings(track);
  };

  const selectTrack = (trackId, options = {}) => {
    if (!options.preservePlaylist && playlistIsActive()) clearPlaylist();
    const track = state.tracks.find((item) => item.id === trackId) || state.tracks[0];
    if (!track) return;
    resetPlaybackQualification();
    state.selectedId = track.id;
    state.mediaMode = null;
    applyTheme(track);
    text(elements.coverNumber, track.id);
    text(elements.coverTitle, track.title);
    text(elements.coverBook, `${track.author} 《${track.book}》`);
    text(elements.playerStatus, mediaStatus(track.id).label);
    text(elements.playerNumber, `TRACK ${track.id}`);
    text(elements.playerTitle, track.title);
    text(elements.playerBook, `${track.author} 《${track.book}》`);
    text(elements.playerMessage, track.message);
    text(elements.playerHook, track.hook);
    text(elements.selectionStatus, `선택한 곡은 〈${track.title}〉입니다.`);
    updateShareButtons(track);
    renderSourceSwitch(track);
    if (state.repeatOne && !["audio", "video"].includes(state.mediaMode)) setRepeatOneState(false);
    renderDetails(track);
    for (const link of elements.viewLinks) {
      link.href = `?view=${link.dataset.viewLink}&track=${track.id}`;
    }
    updatePlayCountViews();
    updatePlaylistControls();
    updateDocumentTitle();
    if (options.historyMode) updateViewUrl(state.activeView, options.historyMode);
  };

  const playLocalMedia = (player) => {
    const source = player.getAttribute("src");
    player.play().catch((error) => {
      if (error.name === "AbortError" || !isActiveLocalPlayer(player) || player.getAttribute("src") !== source || player.error) return;
      updatePlaylistControls(error.name === "NotAllowedError" && playlistIsActive()
        ? "상단의 재생 버튼을 누르면 랜덤 재생이 이어집니다."
        : "재생을 시작하지 못했습니다. 상단의 재생 버튼을 다시 눌러 주세요.");
    });
  };

  const playPlaylistItem = () => {
    if (!playlistIsActive()) return;
    const trackId = state.playlistQueue[state.playlistIndex];
    selectTrack(trackId, { historyMode: "replace", preservePlaylist: true });
    if (state.mediaMode !== "audio" || elements.mainPlayer.hidden) {
      const queue = state.playlistQueue;
      window.setTimeout(() => {
        if (state.playlistQueue === queue) advancePlaylist();
      }, 0);
      return;
    }
    playLocalMedia(elements.mainPlayer);
  };

  const advancePlaylist = () => {
    if (!playlistIsActive()) return;
    if (state.playlistIndex >= state.playlistQueue.length - 1) {
      const finishedLabel = playlistLabel();
      clearPlaylist(`${finishedLabel}이 끝났습니다. 다시 들으려면 버튼을 눌러 주세요.`);
      return;
    }
    state.playlistIndex += 1;
    playPlaylistItem();
  };

  const startPlaylist = (mode) => {
    const ids = audioTracks().map((track) => track.id);
    if (ids.length === 0) {
      clearPlaylist("연속 재생할 보관 음원이 아직 없습니다.");
      return;
    }
    setRepeatOneState(false);
    state.playlistMode = mode;
    state.playlistQueue = mode === "shuffle" ? shuffleIds(ids) : ids;
    state.playlistIndex = 0;
    playPlaylistItem();
  };

  const openSelectedTrackJournal = (event) => {
    if (!isPlainLinkClick(event)) return;
    event.preventDefault();
    if (!requestJournalTrackSelection(state.selectedId)) return;
    setActiveView("journal", { historyMode: "push", focus: false });
    window.requestAnimationFrame(() => {
      if (state.activeView !== "journal") return;
      focusJournalEditor();
      text(elements.viewStatus, `〈${selectedTrack()?.title || "선택한 노래"}〉에 대한 한 줄 기록으로 이동했습니다.`);
    });
  };

  const bindControls = () => {
    elements.trackSearch.addEventListener("input", (event) => {
      state.query = normalizeSearchText(event.target.value).split(/\s+/).filter(Boolean);
      renderLibrary();
    });
    elements.statusFilter.addEventListener("change", (event) => {
      state.filter = event.target.value;
      renderLibrary();
    });
    elements.journalTrackSelect.addEventListener("change", (event) => {
      requestJournalTrackSelection(event.target.value);
    });
    elements.journalReflectionInput.addEventListener("input", () => {
      elements.journalReflectionInput.setCustomValidity("");
      const savedText = state.personalReflections[journalEditorTrackId]?.text || "";
      journalEditorDirty = elements.journalReflectionInput.value !== savedText;
      updateReflectionCharacterCount();
    });
    elements.journalReflectionForm.addEventListener("submit", (event) => {
      event.preventDefault();
      saveJournalReflection();
    });
    elements.deleteJournalReflection.addEventListener("click", deleteJournalReflection);
    elements.exportJournalButton.addEventListener("click", exportJournalMarkdown);
    window.addEventListener("beforeunload", (event) => {
      if (!journalEditorDirty) return;
      event.preventDefault();
      event.returnValue = "";
    });
    elements.clearPersonalLibraryButton.addEventListener("click", openClearPersonalLibraryDialog);
    elements.cancelClearPersonalLibrary.addEventListener("click", () => {
      elements.clearPersonalLibraryDialog.close("cancel");
      elements.clearPersonalLibraryButton.focus({ preventScroll: true });
    });
    elements.clearPersonalLibraryDialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      elements.clearPersonalLibraryDialog.close("cancel");
      elements.clearPersonalLibraryButton.focus({ preventScroll: true });
    });
    elements.confirmClearPersonalLibrary.addEventListener("click", () => {
      clearPersonalLibrary();
      elements.clearPersonalLibraryDialog.close("cleared");
      focusJournalManagement();
    });
    window.addEventListener("storage", syncPersonalLibraryFromStorage);
    elements.libraryJump.addEventListener("click", () => {
      elements.librarySection.scrollIntoView({ block: "start" });
      window.requestAnimationFrame(() => focusTemporarily(elements.libraryHeading));
      text(elements.viewStatus, "음악 보관함 곡 목록으로 이동했습니다.");
    });
    elements.heroListen.addEventListener("click", () => {
      const firstAvailable = state.tracks.find((track) => mediaStatus(track.id).key !== "pending") || state.tracks[0];
      if (!firstAvailable) return;
      openTrackInLibrary(firstAvailable.id);
      const player = activeLocalPlayer();
      if (player && isActiveLocalPlayer(player) && player.paused) playLocalMedia(player);
    });
    for (const button of elements.shareButtons) button.addEventListener("click", shareSelectedTrack);
    elements.shareLinkClose.addEventListener("click", () => elements.shareLinkDialog.close());
    elements.editorialJournalLink.addEventListener("click", openSelectedTrackJournal);
    elements.shuffleButton.addEventListener("click", () => {
      if (state.playlistMode === "shuffle") {
        clearPlaylist();
        text(elements.viewStatus, "랜덤 재생을 껐습니다.");
        return;
      }
      startPlaylist("shuffle");
    });
    elements.repeatOneButton.addEventListener("click", () => {
      if (elements.repeatOneButton.disabled) return;
      const next = !state.repeatOne;
      if (next) {
        state.playlistMode = null;
        state.playlistQueue = [];
        state.playlistIndex = -1;
        if (activeLocalPlayer()?.ended) resetPlaybackQualification();
      }
      setRepeatOneState(next);
      const title = selectedTrack()?.title || "선택한 노래";
      text(elements.viewStatus, `〈${title}〉 한 곡 반복을 ${next ? "켰습니다" : "껐습니다"}.`);
      updatePlaylistControls();
    });
    elements.playbackToggleButton.addEventListener("click", () => {
      const player = activeLocalPlayer();
      if (elements.playbackToggleButton.disabled || !player || player.hidden) return;
      if (!player.paused && !player.ended) {
        player.pause();
        return;
      }
      if (player.ended) {
        resetPlaybackQualification();
        player.currentTime = 0;
      }
      playLocalMedia(player);
    });

    const bindLocalPlayer = (player, mode) => {
      player.addEventListener("ended", () => {
        if (!isActiveLocalPlayer(player) || !player.ended) return;
        if (playbackQualification?.player === player) playbackQualification.finished = true;
        updatePlaylistControls();
        if (mode === "audio" && !state.repeatOne) advancePlaylist();
      });
      player.addEventListener("play", () => {
        if (!isActiveLocalPlayer(player) || player.paused) return;
        const session = qualificationFor(player);
        session.lastMediaTime = Number(player.currentTime) || 0;
        updatePlaylistControls();
      });
      player.addEventListener("playing", () => {
        if (!isActiveLocalPlayer(player) || player.paused) return;
        recordRecentTrack(state.selectedId);
        const session = qualificationFor(player);
        session.lastMediaTime = Number(player.currentTime) || 0;
        updatePlaylistControls();
      });
      player.addEventListener("pause", () => {
        if (!isActiveLocalPlayer(player) || !player.paused) return;
        if (playbackQualification?.player === player) {
          playbackQualification.lastMediaTime = Number(player.currentTime) || 0;
        }
        updatePlaylistControls();
      });
      player.addEventListener("seeking", () => {
        if (playbackQualification?.player === player) {
          playbackQualification.lastMediaTime = Number(player.currentTime) || 0;
        }
      });
      player.addEventListener("seeked", () => {
        if (playbackQualification?.player === player) {
          playbackQualification.lastMediaTime = Number(player.currentTime) || 0;
        }
      });
      player.addEventListener("timeupdate", () => {
        if (isActiveLocalPlayer(player)) updatePlaybackQualification(player);
      });
      player.addEventListener("error", () => {
        if (!isActiveLocalPlayer(player) || !player.error) return;
        const shouldAdvance = mode === "audio" && playlistIsActive();
        showEmptyMedia(
          mode === "audio" ? "음원 파일을 불러오지 못했습니다" : "영상 파일을 불러오지 못했습니다",
          "곡 목록에서 이 노래를 다시 선택해 보세요.",
        );
        updatePlaylistControls(`재생 오류 · 〈${selectedTrack()?.title || "선택한 노래"}〉`);
        if (shouldAdvance) advancePlaylist();
      });
    };
    bindLocalPlayer(elements.mainPlayer, "audio");
    bindLocalPlayer(elements.videoPlayer, "video");
    bindViewNavigation();
    bindResponsiveHeader();
  };

  const showLoadError = () => {
    text(elements.selectionStatus, "노래 목록을 불러오지 못했습니다.");
    text(elements.playerTitle, "잠시 후 다시 열어 주세요");
    text(elements.playerMessage, "필요한 데이터 파일을 확인할 수 없습니다.");
    elements.trackGrid.replaceChildren();
    elements.noResults.hidden = false;
    elements.noResults.querySelector("strong").textContent = "노래 목록을 불러오지 못했습니다.";
    elements.noResults.querySelector("p").textContent = "페이지를 새로고침해 주세요.";
    elements.shuffleButton.disabled = true;
    elements.repeatOneButton.disabled = true;
    updateShareButtons(null);
    setPlaybackToggle("unavailable", "재생 제어", "노래 목록을 불러오지 못해 재생할 수 없습니다", true);
    setHeaderPlaybackStatus("노래 목록을 불러오지 못했습니다", "notice");
  };

  const init = async () => {
    window.__BOOK_SONG_READY__ = false;
    setActiveView(viewFromLocation(), { historyMode: "replace", resetScroll: false, announce: false });
    bindControls();
    try {
      const [tracksResponse, mediaResponse] = await Promise.all([
        fetch("./data/tracks.json", { cache: "no-store" }),
        fetch("./data/media.json", { cache: "no-store" }),
      ]);
      if (!tracksResponse.ok || !mediaResponse.ok) throw new Error("data-load-failed");
      state.tracks = await tracksResponse.json();
      state.media = await mediaResponse.json();
      loadPersonalLibrary();
      loadPersonalReflections();
      text(elements.songCount, String(state.tracks.length));
      elements.heroListen.disabled = state.tracks.length === 0;
      selectTrackFromLocation();
      renderLibrary();
      initializeJournalEditor();
      renderPersonalLibrary();
      if (!state.personalStorageAvailable || !state.reflectionStorageAvailable) {
        setPersonalLibraryStatus(
          "브라우저 설정 때문에 개인 기록을 이 기기에 저장할 수 없습니다. 현재 화면에서만 사용할 수 있습니다.",
          "warning",
        );
      }
      void loadPlayCounts();
      await restoreEditorialSectionFromLocation();
      window.__BOOK_SONG_READY__ = true;
      window.__BOOK_SONG_APP__ = {
        getState: () => ({
          selectedId: state.selectedId,
          count: state.tracks.length,
          mediaMode: state.mediaMode,
          playlistMode: state.playlistMode,
          playlistQueue: [...state.playlistQueue],
          playlistIndex: state.playlistIndex,
          repeatOne: state.repeatOne,
          playableIds: audioTracks().map((track) => track.id),
          activeView: state.activeView,
          playCounts: { ...state.playCounts },
          playCountsStatus: state.playCountsStatus,
          favorites: [...state.personalLibrary.favorites],
          recent: [...state.personalLibrary.recent],
          reflections: structuredClone(state.personalReflections),
          personalStorageAvailable: state.personalStorageAvailable,
          reflectionStorageAvailable: state.reflectionStorageAvailable,
          qualifyingTrackId: playbackQualification?.trackId || null,
          qualifiedSeconds: playbackQualification?.playedSeconds || 0,
          playCountRecorded: Boolean(playbackQualification?.counted),
        }),
        parseYoutubeId,
        getSharePayload: () => {
          const track = selectedTrack();
          return track ? sharePayloadForTrack(track) : null;
        },
        selectTrack: (id) => selectTrack(String(id).padStart(2, "0")),
        startPlaylist,
        setView: (view) => setActiveView(view, { resetScroll: false, announce: false }),
      };
    } catch (error) {
      console.error("노래 데이터를 불러오지 못했습니다.", error);
      showLoadError();
    }
  };

  init();
})();
