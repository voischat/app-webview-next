import { WL_ConfigID } from '../runtime/main/config';
declare const WeilaRingPlayer: {
    ringCache: Map<number, string>;
    weila_playRing(id: WL_ConfigID): Promise<boolean>;
};
export default WeilaRingPlayer;
