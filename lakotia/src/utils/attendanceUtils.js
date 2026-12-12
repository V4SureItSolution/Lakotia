import axios from "axios";
import { API_BASE } from "../config";

const formatLocalDate = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

/**
 * Fetches attendance summary for a given month & year.
 * Uses saved `/api/attendance/summary` records first, and falls back to
 * calculating from raw `/api/attendance` + `/api/holidays` so workingDays,
 * present, and leave are always connected to real attendance data.
 */
export async function fetchConnectedAttendanceSummary(month, year, employeeList = []) {
  const m = Number(month);
  const y = Number(year);
  if (!m || !y) return [];

  const daysInMonth = new Date(y, m, 0).getDate();
  const summaryByEmail = {};

  // 1. Try saved monthly summary
  try {
    const res = await axios.get(`${API_BASE}/attendance/summary`, {
      params: { month: m, year: y },
    });
    if (Array.isArray(res.data)) {
      res.data.forEach((a) => {
        if (!a.email) return;
        const key = a.email.toLowerCase();
        const totalDays = Number(a.total_days) || daysInMonth;
        const absent = Number(a.absent) || 0;
        const present =
          a.present !== undefined && a.present !== null
            ? Number(a.present)
            : Math.max(0, totalDays - absent);
        summaryByEmail[key] = {
          email: a.email,
          leave: absent,
          present,
          workingDays: totalDays,
        };
      });
    }
  } catch (err) {
    console.error("Error fetching attendance summary:", err);
  }

  // 2. Fallback: if summary is missing for any employee (or empty), compute from raw attendance + holidays
  const missingEmployees = (employeeList || []).filter(
    (emp) => emp.email && !summaryByEmail[emp.email.toLowerCase()]
  );

  if (Object.keys(summaryByEmail).length === 0 || missingEmployees.length > 0) {
    try {
      const [attRes, holRes] = await Promise.all([
        axios.get(`${API_BASE}/attendance`),
        axios.get(`${API_BASE}/holidays`).catch(() => ({ data: [] })),
      ]);

      const rawAttendance = Array.isArray(attRes.data) ? attRes.data : [];
      const rawHolidays = Array.isArray(holRes.data) ? holRes.data : [];
      const holidays = rawHolidays.map((h) => {
        const dt = new Date(h.date || h);
        return { month: dt.getMonth() + 1, day: dt.getDate() };
      });

      const targetEmployees =
        missingEmployees.length > 0
          ? missingEmployees
          : Array.from(
              new Map(
                rawAttendance
                  .filter((r) => r.email)
                  .map((r) => [r.email.toLowerCase(), { email: r.email }])
              ).values()
            );

      targetEmployees.forEach((emp) => {
        const emailKey = emp.email.toLowerCase();
        if (summaryByEmail[emailKey]) return;

        const userRecords = rawAttendance.filter((rec) => {
          if (!rec.email || rec.email.toLowerCase() !== emailKey || !rec.date) {
            return false;
          }
          const recDate = new Date(rec.date);
          return recDate.getMonth() + 1 === m && recDate.getFullYear() === y;
        });

        let present = 0;
        let absent = 0;

        for (let day = 1; day <= daysInMonth; day++) {
          const currentDate = new Date(y, m - 1, day);
          const dateStr = formatLocalDate(currentDate);

          const isSunday = currentDate.getDay() === 0;
          const isHoliday = holidays.some((h) => h.month === m && h.day === day);

          if (isSunday || isHoliday) {
            present += 1;
            continue;
          }

          const dayRecords = userRecords.filter((r) => {
            const recDate = new Date(r.date);
            return formatLocalDate(recDate) === dateStr;
          });

          let totalHours = 0;
          dayRecords.forEach((rec) => {
            const dVal = rec?.duration;
            if (typeof dVal === "number") {
              totalHours += dVal;
            } else if (typeof dVal === "string") {
              const match = dVal.match(/(\d+)h\s*(\d*)m?/);
              const hr = match ? parseInt(match[1], 10) : 0;
              const min = match && match[2] ? parseInt(match[2], 10) : 0;
              totalHours += hr + min / 60;
            }
          });

          if (totalHours >= 8) {
            present += 1;
          } else if (totalHours >= 4) {
            present += 0.5;
            absent += 0.5;
          } else {
            absent += 1;
          }
        }

        summaryByEmail[emailKey] = {
          email: emp.email,
          leave: Number(absent.toFixed(1)),
          present: Number(present.toFixed(1)),
          workingDays: daysInMonth,
        };
      });
    } catch (err) {
      console.error("Error computing fallback attendance summary:", err);
    }
  }

  return Object.values(summaryByEmail);
}
