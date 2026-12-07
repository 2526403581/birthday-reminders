(function (root) {
  "use strict";

  const dateHeaders = new Set(["dob", "date of birth", "birth date", "birthday", "birthdate"]);
  const nameHeaders = new Set(["name", "student name", "full name", "person name"]);
  const months = new Map();
  const monthNames = [
    ["january", "jan"], ["february", "feb"], ["march", "mar"], ["april", "apr"],
    ["may", "may"], ["june", "jun"], ["july", "jul"], ["august", "aug"],
    ["september", "sep", "sept"], ["october", "oct"], ["november", "nov"], ["december", "dec"]
  ];
  monthNames.forEach((names, index) => {
    names.forEach((name) => months.set(name, index + 1));
  });

  function parseBirthday(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return { month: value.getUTCMonth() + 1, day: value.getUTCDate() };
    }

    const text = String(value == null ? "" : value).trim();
    if (!text) return null;

    const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(text);
    if (iso) {
      const month = Number(iso[2]);
      const day = Number(iso[3]);
      return validMonthDay(month, day) ? { month, day } : null;
    }

    const natural = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\s*(\d{4})?$/i.exec(text);
    if (!natural) return null;
    const day = Number(natural[1]);
    const month = months.get(natural[2].toLowerCase());
    return month && validMonthDay(month, day) ? { month, day } : null;
  }

  function validMonthDay(month, day) {
    return Number.isInteger(month) && month >= 1 && month <= 12
      && Number.isInteger(day) && day >= 1 && day <= new Date(Date.UTC(2000, month, 0)).getUTCDate();
  }

  function normalizeName(value) {
    return String(value == null ? "" : value).trim().replace(/\s+/g, " ");
  }

  function normalizeHeader(value) {
    return normalizeName(value).toLowerCase();
  }

  function chooseColumns(rows) {
    for (let rowIndex = 0; rowIndex < Math.min(rows.length, 10); rowIndex += 1) {
      const row = rows[rowIndex];
      const dateColumn = row.findIndex((value) => dateHeaders.has(normalizeHeader(value)));
      if (dateColumn !== -1) {
        const nameColumn = row.findIndex((value) => nameHeaders.has(normalizeHeader(value)));
        return {
          dateColumn,
          nameColumn: nameColumn === -1
            ? inferNameColumn(rows, dateColumn, rowIndex)
            : nameColumn,
          headerRow: rowIndex
        };
      }
    }

    const dateScores = new Map();
    rows.forEach((row) => row.forEach((value, column) => {
      if (parseBirthday(value)) dateScores.set(column, (dateScores.get(column) || 0) + 1);
    }));
    if (!dateScores.size) return null;
    let dateColumn = null;
    let highestDateScore = -1;
    dateScores.forEach((score, column) => {
      if (score > highestDateScore) {
        dateColumn = column;
        highestDateScore = score;
      }
    });

    return { dateColumn, nameColumn: inferNameColumn(rows, dateColumn, null), headerRow: null };
  }

  function inferNameColumn(rows, dateColumn, headerRow) {
    const nameScores = new Map();
    rows.forEach((row, rowIndex) => row.forEach((value, column) => {
      if (column === dateColumn || typeof value !== "string") return;
      const name = normalizeName(value);
      if (!name || /^\d+$/.test(name) || nameHeaders.has(normalizeHeader(name))
        || dateHeaders.has(normalizeHeader(name))) return;
      if (rowIndex === headerRow) return;
      const score = Math.min(name.length, 40) + (name.includes(" ") ? 10 : 0);
      nameScores.set(column, (nameScores.get(column) || 0) + score);
    }));
    let nameColumn = null;
    let highestNameScore = -1;
    nameScores.forEach((score, column) => {
      if (score > highestNameScore) {
        nameColumn = column;
        highestNameScore = score;
      }
    });
    return nameColumn;
  }

  function importSheets(sheets) {
    const result = { birthdays: [], issues: [], sheets: [] };
    const unique = new Map();
    sheets.forEach(({ name, rows, rowOffset }) => {
      result.sheets.push(name);
      if (!rows.some((row) => row.some((value) => String(value == null ? "" : value).trim()))) return;

      const columns = chooseColumns(rows);
      if (!columns) {
        result.issues.push({ sheet: name, row: 0, message: "Could not identify a birthday column." });
        return;
      }

      rows.forEach((row, index) => {
        if (index === columns.headerRow) return;
        if (!row.some((value) => String(value == null ? "" : value).trim())) return;
        const excelRow = index + (rowOffset || 0) + 1;
        const rawName = columns.nameColumn == null ? "" : row[columns.nameColumn];
        const personName = normalizeName(rawName);
        const birthday = parseBirthday(row[columns.dateColumn]);
        if (!personName) {
          result.issues.push({ sheet: name, row: excelRow, message: "Could not identify a person's name." });
          return;
        }
        if (!birthday) {
          const rawDate = row[columns.dateColumn];
          const message = rawDate == null || String(rawDate).trim() === ""
            ? "Birthday is blank."
            : `Could not interpret birthday '${String(rawDate)}'.`;
          result.issues.push({ sheet: name, row: excelRow, message });
          return;
        }

        const key = `${personName.toLowerCase()}|${birthday.month}|${birthday.day}`;
        const source = `${name}, row ${excelRow}`;
        const existing = unique.get(key);
        if (existing) {
          existing.sources.push(source);
        } else {
          unique.set(key, {
            name: personName,
            month: birthday.month,
            day: birthday.day,
            sources: [source]
          });
        }
      });
    });
    result.birthdays = Array.from(unique.values());
    return result;
  }

  function dateAtMidnight(value) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }

  function addDays(value, days) {
    const result = dateAtMidnight(value);
    result.setDate(result.getDate() + days);
    return result;
  }

  function occurrence(person, year) {
    if (person.month === 2 && person.day === 29 && new Date(year, 1, 29).getMonth() !== 1) {
      return new Date(year, 1, 28);
    }
    return new Date(year, person.month - 1, person.day);
  }

  function nextBirthday(person, today) {
    const base = dateAtMidnight(today);
    const thisYear = occurrence(person, base.getFullYear());
    return thisYear >= base ? thisYear : occurrence(person, base.getFullYear() + 1);
  }

  function remindersForDate(birthdays, today) {
    const target = addDays(today, 3);
    return birthdays.filter((person) => nextBirthday(person, target).getTime() === target.getTime());
  }

  function upcomingBirthdays(birthdays, today, days) {
    const end = addDays(today, days == null ? 30 : days);
    return birthdays.map((person) => ({ person, date: nextBirthday(person, today) }))
      .filter((entry) => entry.date >= dateAtMidnight(today) && entry.date <= end)
      .sort((left, right) => left.date - right.date || left.person.name.localeCompare(right.person.name));
  }

  function reminderDateLabel(birthdayDate, today) {
    const reminder = addDays(birthdayDate, -3);
    if (reminder < dateAtMidnight(today)) return "Reminder date passed";
    if (reminder.getTime() === dateAtMidnight(today).getTime()) return "Today";
    return reminder.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  const api = {
    addDays,
    importSheets,
    nextBirthday,
    occurrence,
    parseBirthday,
    reminderDateLabel,
    remindersForDate,
    upcomingBirthdays
  };
  root.BirthdayCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
