import type { ReactNode } from "react";
import { useHasPanel } from "../../hooks/useIsMobile";

type Props = {
  poster: ReactNode;
  /** The way back. Where the poster is a band above the rest, it lies on that. */
  back: ReactNode;
  children: ReactNode;
};

/** The page of an event: its poster at the full height with the rest beside it, or a band above it on a phone and a tablet. */
export default function PosterPage({ poster, back, children }: Props) {
  const isBeside = useHasPanel();
  return (
    <article className="relative h-full wide:grid wide:grid-cols-[minmax(0,46%)_minmax(0,1fr)]">
      {poster}
      <div className="relative no-scrollbar px-11 pb-[50px] max-md:px-[18px] max-md:pb-10 wide:overflow-y-auto">
        <div className="h-7 max-md:h-5 wide:mb-[30px] wide:h-[60px]">{isBeside && back}</div>
        <div className="max-w-[620px] wide:max-w-[460px]">{children}</div>
      </div>
    </article>
  );
}

/** The day and time in large, or the title of a poster that the host made. */
export const PageTitle = ({ children }: { children: ReactNode }) => (
  <h1 className="text-40 font-bold leading-[42px] tracking-tighter narrow [text-wrap:balance] max-xl:text-28 max-xl:leading-8">
    {children}
  </h1>
);
