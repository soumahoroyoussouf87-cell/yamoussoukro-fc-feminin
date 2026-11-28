import { describe, expect, it } from "vitest";
import { embedUrl, formatTime, parseTime, parseYouTube } from "@/lib/video/youtube";

describe("Liens YouTube", () => {
  it("reconnaît les formes courantes d'adresse", () => {
    for (const u of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtu.be/dQw4w9WgXcQ", "https://youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/embed/dQw4w9WgXcQ", "https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=share", "dQw4w9WgXcQ", "https://www.youtube.com/live/dQw4w9WgXcQ?si=abc"]) {
      expect(parseYouTube(u)?.id).toBe("dQw4w9WgXcQ");
    }
    expect(parseYouTube("https://youtu.be/dQw4w9WgXcQ?t=95")?.start).toBe(95);
    expect(parseYouTube("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s")?.start).toBe(90);
  });
  it("refuse ce qui n'est pas YouTube", () => {
    for (const u of ["https://vimeo.com/123456", "https://evil.com/watch?v=dQw4w9WgXcQ", "bonjour", "https://www.youtube.com/watch?v=court"]) expect(parseYouTube(u)).toBeNull();
  });
  it("lit et écrit les temps", () => {
    expect(parseTime("12:30")).toBe(750);
    expect(parseTime("1:02:03")).toBe(3723);
    expect(parseTime("75")).toBe(75);
    expect(parseTime("1h2m3s")).toBe(3723);
    expect(parseTime("12:75")).toBeNull();
    expect(parseTime("abc")).toBeNull();
    expect(formatTime(3723)).toBe("1:02:03");
    expect(formatTime(95)).toBe("1:35");
  });
  it("le lecteur intégré est limité à l'intervalle de la séquence", () => {
    const u = new URL(embedUrl("dQw4w9WgXcQ", { start: 750.4, end: 790.2 }));
    expect(u.hostname).toBe("www.youtube-nocookie.com");
    expect(u.searchParams.get("start")).toBe("750");
    expect(u.searchParams.get("end")).toBe("791");
  });
});
