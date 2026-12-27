import { FrontPoster } from "@components/preview/LinkPosters";
import { pictureOf, shared } from "~/server/linkPicture";

/** Drawn once, when the app is built. */
export const dynamic = "force-static";

const DAY = 86_400;

/** What a chat shows of the front page, and of every page without a picture of its own. */
export const GET = () => pictureOf(<FrontPoster />, { cache: shared(DAY) });
