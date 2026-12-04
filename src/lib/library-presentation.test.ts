import { describe, expect, it } from "vitest";
import { libraryPresentation } from "./library-presentation";
describe("library presentation",()=>{
  it("removes the imported author prefix and preserves the page range",()=>{
    expect(libraryPresentation("N. Mahmudov — O‘qituvchi nutq madaniyati (48–94-bet)","Pedagogika",[]).name).toBe("O‘qituvchi nutq madaniyati (48–94-bet)");
    expect(libraryPresentation("A. Q. Munavvarov — Pedagogika","Pedagogika",[]).name).toBe("Pedagogika");
  });
  it("preserves unrelated titles",()=>{
    expect(libraryPresentation("Pedagogik mahorat bo‘yicha 50 ta test",null,[]).name).toBe("Pedagogik mahorat bo‘yicha 50 ta test");
  });
});
