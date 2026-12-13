const LOCALE = "en-GB";

export function startClock() {
  const hours = document.getElementById("clock-hours");
  const minutes = document.getElementById("clock-minutes");
  const time = document.getElementById("clock-time");
  const date = document.getElementById("clock-date");
  const dateFormat = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long" });
  let timer = 0;

  const tick = () => {
    const now = new Date();
    hours.textContent = String(now.getHours()).padStart(2, "0");
    minutes.textContent = String(now.getMinutes()).padStart(2, "0");
    time.dateTime = now.toISOString();
    const text = dateFormat.format(now);
    date.textContent = text.charAt(0).toUpperCase() + text.slice(1);
    timer = setTimeout(tick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
  };

  tick();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    clearTimeout(timer);
    tick();
  });
}
