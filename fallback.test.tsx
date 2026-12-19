import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Loader, Missing } from "./src/Fallback";

it("affiche les deux faces et les six projets sans dépendre de Convex", () => {
  expect(renderToStaticMarkup(<Loader />)).toMatch(/SLOP.*PWÒP.*Chargement des visuels/);
  expect(renderToStaticMarkup(<Missing />).match(/marvinl.com\/projets\//g)).toHaveLength(6);
});
