(function () {
  "use strict";

  const STORAGE_KEY = "birthday-reminders-data-v1";
  const ALERT_KEY = "birthday-reminders-alert-date-v1";
  const core = window.BirthdayCore;
  const fileInput = document.getElementById("workbook-input");
  const status = document.getElementById("status");
  const todayList = document.getElementById("today-list");
  const upcomingList = document.getElementById("upcoming-list");
  const issuesList = document.getElementById("issues-list");
  const reminderNotice = document.getElementById("reminder-notice");
  const summary = document.getElementById("summary");
  const todayCount = document.getElementById("today-count");
  const issueCount = document.getElementById("issue-count");
  const clearButton = document.getElementById("clear-button");
  const notificationsButton = document.getElementById("notifications-button");
  const calendarExportButton = document.getElementById("calendar-export-button");

  let savedData = { birthdays: [], issues: [], sheets: [] };
  let refreshTimer = null;

  function setStatus(message, state) {
    status.textContent = message;
    if (state) status.dataset.state = state;
    else delete status.dataset.state;
  }

  function addText(parent, tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = text;
    parent.appendChild(element);
    return element;
  }

  function formatBirthday(birthday) {
    return birthday.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric"
    });
  }

  function renderPeople(container, entries, emptyMessage, today, showReminder) {
    container.replaceChildren();
    if (!entries.length) {
      container.classList.add("empty-state");
      container.textContent = emptyMessage;
      return;
    }
    container.classList.remove("empty-state");
    entries.forEach((entry) => {
      const person = entry.person || entry;
      const birthday = entry.date || core.occurrence(person, addDaysLocal(today, 3).getFullYear());
      const row = document.createElement("article");
      row.className = "person-row";
      const details = document.createElement("div");
      addText(details, "div", "person-name", person.name);
      if (person.sources && person.sources.length) {
        addText(details, "div", "person-detail", person.sources.join("; "));
      }
      row.appendChild(details);
      const dateDetail = document.createElement("div");
      dateDetail.className = "person-date";
      addText(dateDetail, "div", "", formatBirthday(birthday));
      if (showReminder) {
        addText(dateDetail, "div", "person-detail", "Birthday in 3 days");
      } else {
        addText(dateDetail, "div", "person-detail", core.reminderDateLabel(birthday, today));
      }
      row.appendChild(dateDetail);
      container.appendChild(row);
    });
  }

  function addDaysLocal(value, days) {
    return core.addDays(value, days);
  }

  function appendEmptyIssue(message) {
    const row = document.createElement("tr");
    const cell = addText(row, "td", "empty-cell", message);
    cell.colSpan = 3;
    issuesList.replaceChildren(row);
  }

  function renderIssues() {
    issuesList.replaceChildren();
    if (!savedData.issues.length) {
      appendEmptyIssue(savedData.sheets.length ? "No rows need attention." : "Import a workbook to check its rows.");
      return;
    }
    savedData.issues.forEach((issue) => {
      const row = document.createElement("tr");
      addText(row, "td", "", issue.sheet);
      addText(row, "td", "", issue.row ? String(issue.row) : "—");
      addText(row, "td", "", issue.message);
      issuesList.appendChild(row);
    });
  }

  function todayKey() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function escapeCalendarText(value) {
    return String(value)
      .replace(/\\/g, "\\\\")
      .replace(/\r\n|\r|\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  }

  function foldCalendarLine(line) {
    const encoder = new TextEncoder();
    let folded = "";
    let lineLength = 0;
    for (const character of line) {
      const characterLength = encoder.encode(character).length;
      if (lineLength + characterLength > 75) {
        folded += "\r\n ";
        lineLength = 1;
      }
      folded += character;
      lineLength += characterLength;
    }
    return folded;
  }

  function createPhoneCalendar() {
    const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Bethel JY//Birthday Reminders//EN",
      "CALSCALE:GREGORIAN"
    ];

    savedData.birthdays.forEach((person) => {
      const month = String(person.month).padStart(2, "0");
      const day = String(person.day).padStart(2, "0");
      const date = `2000${month}${day}`;
      const endDate = core.addDays(new Date(2000, person.month - 1, person.day), 1);
      const endDateString = `${endDate.getFullYear()}${String(endDate.getMonth() + 1).padStart(2, "0")}${String(endDate.getDate()).padStart(2, "0")}`;
      const yearlyRule = person.month === 2 && person.day === 29
        ? "RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1"
        : "RRULE:FREQ=YEARLY";
      const uid = `birthday-${month}-${day}-${encodeURIComponent(person.name)}@birthday-reminders.local`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${now}`,
        `DTSTART;VALUE=DATE:${date}`,
        `DTEND;VALUE=DATE:${endDateString}`,
        yearlyRule,
        `SUMMARY:${escapeCalendarText(`${person.name}'s birthday`)}`,
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeCalendarText(`Birthday in 3 days: ${person.name}`)}`,
        "TRIGGER:-P3D",
        "END:VALARM",
        "END:VEVENT"
      );
    });

    lines.push("END:VCALENDAR");
    return `${lines.map(foldCalendarLine).join("\r\n")}\r\n`;
  }

  function exportPhoneCalendar() {
    if (!savedData.birthdays.length) {
      setStatus("Import a workbook with birthdays before downloading the phone calendar.", "error");
      return;
    }

    try {
      const calendar = createPhoneCalendar();
      const url = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "birthday-reminders.ics";
      link.hidden = true;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus(`Downloaded a phone calendar with ${savedData.birthdays.length} birthdays and alerts three days before each one. Import it into your phone's calendar app.`, "success");
    } catch (error) {
      setStatus(`Could not create the phone calendar: ${error.message}`, "error");
    }
  }

  function render() {
    const today = new Date();
    const due = core.remindersForDate(savedData.birthdays, today);
    const upcoming = core.upcomingBirthdays(savedData.birthdays, today, 30);
    todayCount.textContent = String(due.length);
    issueCount.textContent = String(savedData.issues.length);
    summary.hidden = !savedData.sheets.length;
    summary.replaceChildren();
    if (savedData.sheets.length) {
      [
        `${savedData.birthdays.length} unique birthdays`,
        `${savedData.issues.length} rows needing attention`,
        `${savedData.sheets.length} sheets`
      ].forEach((label) => addText(summary, "span", "", label));
    }
    clearButton.disabled = !savedData.sheets.length;
    calendarExportButton.disabled = !savedData.birthdays.length;
    renderPeople(todayList, due, savedData.birthdays.length ? "No reminders due today." : "Import a workbook to see reminders.", today, true);
    renderPeople(upcomingList, upcoming, savedData.birthdays.length ? "No birthdays in the next 30 days." : "Import a workbook to see upcoming birthdays.", today, false);
    renderIssues();

    if (due.length) {
      reminderNotice.hidden = false;
      reminderNotice.textContent = `Birthday reminder: ${due.map((person) => person.name).join(", ")} have a birthday in exactly three days.`;
      sendBrowserAlertIfNeeded(due);
    } else {
      reminderNotice.hidden = true;
      reminderNotice.textContent = "";
    }
  }

  function sendBrowserAlertIfNeeded(due) {
    let lastAlert;
    try {
      lastAlert = localStorage.getItem(ALERT_KEY);
      if (lastAlert === todayKey()) return;
      localStorage.setItem(ALERT_KEY, todayKey());
    } catch (error) {
      setStatus(`The reminder is shown on this page, but browser storage is unavailable: ${error.message}`, "error");
      return;
    }

    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification("Birthday reminder — in 3 days", {
          body: due.map((person) => person.name).join(", ")
        });
      } catch (error) {
        setStatus(`The reminder is shown on this page, but the browser alert failed: ${error.message}`, "error");
      }
    }
  }

  function updateNotificationButton() {
    if (!("Notification" in window)) {
      notificationsButton.textContent = "Browser alerts unavailable";
      notificationsButton.disabled = true;
    } else if (Notification.permission === "granted") {
      notificationsButton.textContent = "Browser alerts enabled";
      notificationsButton.disabled = true;
    } else if (Notification.permission === "denied") {
      notificationsButton.textContent = "Browser alerts blocked";
      notificationsButton.disabled = true;
    }
  }

  async function importWorkbook(file) {
    if (!window.XLSX) {
      setStatus("The Excel reader could not load. Check your internet connection and reload the page.", "error");
      return;
    }
    setStatus(`Reading ${file.name} locally…`);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = window.XLSX.read(buffer, { type: "array", cellDates: true });
      const sheets = workbook.SheetNames.map((name) => {
        const worksheet = workbook.Sheets[name];
        const range = worksheet["!ref"] ? window.XLSX.utils.decode_range(worksheet["!ref"]) : null;
        return {
          name,
          rowOffset: range ? range.s.r : 0,
          rows: window.XLSX.utils.sheet_to_json(worksheet, {
            header: 1,
            raw: true,
            defval: "",
            blankrows: true
          })
        };
      });
      const imported = core.importSheets(sheets);
      if (!imported.birthdays.length && !imported.issues.length) {
        setStatus("No rows were found. Check that the selected workbook contains data.", "error");
        return;
      }
      savedData = imported;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(savedData));
      } catch (error) {
        setStatus(`Workbook read, but this browser could not save the birthdays locally: ${error.message}`, "error");
      }
      render();
      if (status.dataset.state !== "error") {
        setStatus(`Imported ${savedData.birthdays.length} unique birthdays from ${file.name}. The workbook was not uploaded.`, "success");
      }
    } catch (error) {
      setStatus(`Could not read this workbook: ${error.message}`, "error");
    }
  }

  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (file) importWorkbook(file);
    fileInput.value = "";
  });

  notificationsButton.addEventListener("click", async () => {
    if (!("Notification" in window)) return;
    try {
      const permission = await Notification.requestPermission();
      updateNotificationButton();
      setStatus(
        permission === "granted"
          ? "Browser alerts enabled. Keep this page open to receive reminders."
          : "Browser alerts were not enabled. Reminders will still appear on this page.",
        permission === "granted" ? "success" : ""
      );
    } catch (error) {
      setStatus(`Could not request browser alert permission: ${error.message}`, "error");
    }
  });

  calendarExportButton.addEventListener("click", exportPhoneCalendar);

  clearButton.addEventListener("click", () => {
    if (!window.confirm("Clear the birthdays saved in this browser? You can import the workbook again later.")) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(ALERT_KEY);
      savedData = { birthdays: [], issues: [], sheets: [] };
      render();
      setStatus("Saved birthdays cleared from this browser.");
    } catch (error) {
      setStatus(`Could not clear browser data: ${error.message}`, "error");
    }
  });

  function loadSavedData() {
    try {
      const serialized = localStorage.getItem(STORAGE_KEY);
      if (serialized) {
        const parsed = JSON.parse(serialized);
        if (!parsed || !Array.isArray(parsed.birthdays) || !Array.isArray(parsed.issues)
          || !Array.isArray(parsed.sheets)) {
          throw new Error("Saved data has an unexpected format.");
        }
        savedData = parsed;
      }
    } catch (error) {
      setStatus(`Could not read saved birthdays from this browser: ${error.message}. Import the workbook again.`, "error");
    }
  }

  function initialize() {
    savedData = { birthdays: [], issues: [], sheets: [] };
    setStatus("Choose a workbook to get started.");
    loadSavedData();
    updateNotificationButton();
    render();
    if (refreshTimer === null) refreshTimer = window.setInterval(render, 60_000);
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((error) => {
        setStatus(`Offline support could not start: ${error.message}`, "error");
      });
    });
  }

  initialize();
})();
