import { createContext, useContext } from "react";

type OpenPlayerFn = (playerId: string) => void;

const PlayerNavContext = createContext<OpenPlayerFn | null>(null);

export const PlayerNavProvider = PlayerNavContext.Provider;

export function useOpenPlayer(): OpenPlayerFn | null {
  return useContext(PlayerNavContext);
}
