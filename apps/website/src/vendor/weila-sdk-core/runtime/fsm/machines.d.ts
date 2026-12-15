import { WL_LoginParam, WL_PromiseCallback, WL_PttAudioItem, WL_PttPackType } from '../main/internal-data';
import type { WL_AudioMsgData } from '../database/db-data';
import { WLPlayerType } from '../audio/audio-data';
interface MainFsmContext {
    loginParam: WL_LoginParam | null;
}
export type MainFsmUserEvent = {
    type: 'FSM_LOAD_RESOURCE_EVT';
    data: WL_PromiseCallback<boolean>;
} | {
    type: 'FSM_LOGIN_SERVER_EVT';
    data: WL_LoginParam;
} | {
    type: 'FSM_LOGOUT_EVT';
} | {
    type: 'FSM_NET_CONNECTED_IND_EVT';
} | {
    type: 'FSM_NET_CONNECTING_IND_EVT';
} | {
    type: 'FSM_NET_DISCONNECT_IND_EVT';
} | {
    type: 'FSM_NET_EXCEPTION_IND_EVT';
} | {
    type: 'FSM_SYSTEM_WATCH_TIMEOUT_EVT';
} | {
    type: 'FSM_LOGIN_PROCEDURE_FAIL_EVT';
    data?: unknown;
} | {
    type: 'FSM_LOGIN_PROCEDURE_SUCC_EVT';
    data?: unknown;
};
type MainFsmActorEvent = {
    type: `xstate.done.actor.${string}`;
    output?: unknown;
} | {
    type: `xstate.error.actor.${string}`;
    error?: unknown;
};
declare const systemWatchdogActor: import("xstate").CallbackActorLogic<MainFsmUserEvent, import("xstate").NonReducibleUnknown, import("xstate").EventObject>;
interface MainFsmSnapshot {
    value: unknown;
    matches: (state: string) => boolean;
}
type MainActor = {
    getSnapshot(): MainFsmSnapshot;
    subscribe(observer: (state: MainFsmSnapshot) => void): void;
    send(event: MainFsmUserEvent): void;
    start(): void;
};
declare const mainFsm: import("xstate").StateMachine<MainFsmContext, {
    type: 'FSM_LOAD_RESOURCE_EVT';
    data: WL_PromiseCallback<boolean>;
} | {
    type: 'FSM_LOGIN_SERVER_EVT';
    data: WL_LoginParam;
} | {
    type: 'FSM_LOGOUT_EVT';
} | {
    type: 'FSM_NET_CONNECTED_IND_EVT';
} | {
    type: 'FSM_NET_CONNECTING_IND_EVT';
} | {
    type: 'FSM_NET_DISCONNECT_IND_EVT';
} | {
    type: 'FSM_NET_EXCEPTION_IND_EVT';
} | {
    type: 'FSM_SYSTEM_WATCH_TIMEOUT_EVT';
} | {
    type: 'FSM_LOGIN_PROCEDURE_FAIL_EVT';
    data?: unknown;
} | {
    type: 'FSM_LOGIN_PROCEDURE_SUCC_EVT';
    data?: unknown;
} | {
    type: `xstate.done.actor.${string}`;
    output?: unknown;
} | {
    type: `xstate.error.actor.${string}`;
    error?: unknown;
}, Record<string, import("xstate").AnyActorRef>, import("xstate").ProvidedActor, import("xstate").ParameterizedObject, import("xstate").ParameterizedObject, string, import("xstate").StateValue, string, MainFsmContext, import("xstate").NonReducibleUnknown, import("xstate").EventObject, any, any, any>;
export type PttFsmUserEvent = {
    type: 'FSM_PLAY_REALTIME_EVT';
    data: WL_PttAudioItem;
} | {
    type: 'FSM_PLAY_HISTORY_EVT';
    data: WL_PttAudioItem[];
} | {
    type: 'FSM_PLAY_SINGLE_EVT';
    data: WL_PttAudioItem;
} | {
    type: 'FSM_PLAY_NEXT_PTT_ITEM_EVT';
    data?: WL_PttAudioItem;
} | {
    type: 'FSM_REQ_TALK_EVT';
    data: {
        callback: WL_PromiseCallback<boolean>;
        stopByErr: boolean;
    };
} | {
    type: 'FSM_REL_TALK_EVT';
    data?: {
        stopByErr: boolean;
    };
} | {
    type: 'FSM_PTT_CODED_DATA_EVT';
    data: Uint8Array;
} | {
    type: 'FSM_FEED_PTT_PAYLOAD_EVT';
    data: WL_PttAudioItem;
} | {
    type: 'FSM_PTT_OUT_OF_PAYLOAD_EVT';
} | {
    type: 'FSM_PTT_ITEM_PLAY_END_EVT';
} | {
    type: 'FSM_PTT_CHECK_RESOURCE_EVT';
} | {
    type: 'FSM_STOP_AND_PLAY_NEXT_EVT';
} | {
    type: 'FSM_PAUSE_PLAY_EVT';
} | {
    type: 'FSM_RESUME_PLAY_EVT';
} | {
    type: 'FSM_STOP_EVT';
    data?: unknown;
} | {
    type: 'FSM_PLAY_END_EVT';
    data?: unknown;
} | {
    type: 'FSM_END_BACK_TO_IDLE_EVT';
};
type PttFsmActorEvent = MainFsmActorEvent;
export type PttFsmEvent = PttFsmUserEvent | PttFsmActorEvent;
export interface PttTalkBurst {
    callback: WL_PromiseCallback<boolean>;
    stopByErr: boolean;
    curMarker: WL_PttPackType | null;
    seqOfPackage: number;
    frameBuffer: Uint8Array[] | null;
}
export interface PttFsmContext {
    activePlayerType: WLPlayerType | null;
    pendingStopEvent: PttFsmUserEvent | null;
    talk: PttTalkBurst | null;
    playingAudioList: string[];
    playingAudioMap: Map<string, WL_PttAudioItem>;
    waitingAudioMap: Map<string, WL_PttAudioItem>;
    recentCompletedAudioMap: Map<string, WL_AudioMsgData>;
    streamPttPlayItem: WL_PttAudioItem | null;
    singlePttPlayItem: WL_PttAudioItem | null;
    historyPttPlayItems: WL_PttAudioItem[] | null;
    historyPttPlayIndex: number;
}
export type StartPlaybackFamily = 'realtime' | 'single' | 'history';
export interface StartPlaybackInput {
    family: StartPlaybackFamily;
    playerType: WLPlayerType;
}
declare const pttFsm: import("xstate").StateMachine<PttFsmContext, {
    type: `xstate.done.actor.${string}`;
    output?: unknown;
} | {
    type: `xstate.error.actor.${string}`;
    error?: unknown;
} | {
    type: 'FSM_PLAY_REALTIME_EVT';
    data: WL_PttAudioItem;
} | {
    type: 'FSM_PLAY_HISTORY_EVT';
    data: WL_PttAudioItem[];
} | {
    type: 'FSM_PLAY_SINGLE_EVT';
    data: WL_PttAudioItem;
} | {
    type: 'FSM_PLAY_NEXT_PTT_ITEM_EVT';
    data?: WL_PttAudioItem;
} | {
    type: 'FSM_REQ_TALK_EVT';
    data: {
        callback: WL_PromiseCallback<boolean>;
        stopByErr: boolean;
    };
} | {
    type: 'FSM_REL_TALK_EVT';
    data?: {
        stopByErr: boolean;
    };
} | {
    type: 'FSM_PTT_CODED_DATA_EVT';
    data: Uint8Array;
} | {
    type: 'FSM_FEED_PTT_PAYLOAD_EVT';
    data: WL_PttAudioItem;
} | {
    type: 'FSM_PTT_OUT_OF_PAYLOAD_EVT';
} | {
    type: 'FSM_PTT_ITEM_PLAY_END_EVT';
} | {
    type: 'FSM_PTT_CHECK_RESOURCE_EVT';
} | {
    type: 'FSM_STOP_AND_PLAY_NEXT_EVT';
} | {
    type: 'FSM_PAUSE_PLAY_EVT';
} | {
    type: 'FSM_RESUME_PLAY_EVT';
} | {
    type: 'FSM_STOP_EVT';
    data?: unknown;
} | {
    type: 'FSM_PLAY_END_EVT';
    data?: unknown;
} | {
    type: 'FSM_END_BACK_TO_IDLE_EVT';
}, Record<string, import("xstate").AnyActorRef>, import("xstate").ProvidedActor, import("xstate").ParameterizedObject, import("xstate").ParameterizedObject, string, import("xstate").StateValue, string, unknown, import("xstate").NonReducibleUnknown, import("xstate").EventObject, any, any, any>;
declare const fsmEvents: {
    readonly FSM_LOAD_RESOURCE_EVT: 'FSM_LOAD_RESOURCE_EVT';
    readonly FSM_LOGIN_SERVER_EVT: 'FSM_LOGIN_SERVER_EVT';
    readonly FSM_NET_DISCONNECT_IND_EVT: 'FSM_NET_DISCONNECT_IND_EVT';
    readonly FSM_NET_CONNECTED_IND_EVT: 'FSM_NET_CONNECTED_IND_EVT';
    readonly FSM_NET_CONNECTING_IND_EVT: 'FSM_NET_CONNECTING_IND_EVT';
    readonly FSM_NET_EXCEPTION_IND_EVT: 'FSM_NET_EXCEPTION_IND_EVT';
    readonly FSM_LOGIN_PROCEDURE_FAIL_EVT: 'FSM_LOGIN_PROCEDURE_FAIL_EVT';
    readonly FSM_LOGIN_PROCEDURE_SUCC_EVT: 'FSM_LOGIN_PROCEDURE_SUCC_EVT';
    readonly FSM_SYSTEM_WATCH_TIMEOUT_EVT: 'FSM_SYSTEM_WATCH_TIMEOUT_EVT';
    readonly FSM_LOGOUT_EVT: 'FSM_LOGOUT_EVT';
    readonly FSM_END_BACK_TO_IDLE_EVT: 'FSM_END_BACK_TO_IDLE_EVT';
    readonly FSM_PLAY_REALTIME_EVT: 'FSM_PLAY_REALTIME_EVT';
    readonly FSM_PLAY_HISTORY_EVT: 'FSM_PLAY_HISTORY_EVT';
    readonly FSM_PLAY_SINGLE_EVT: 'FSM_PLAY_SINGLE_EVT';
    readonly FSM_REQ_TALK_EVT: 'FSM_REQ_TALK_EVT';
    readonly FSM_FEED_PTT_PAYLOAD_EVT: 'FSM_FEED_PTT_PAYLOAD_EVT';
    readonly FSM_PTT_OUT_OF_PAYLOAD_EVT: 'FSM_PTT_OUT_OF_PAYLOAD_EVT';
    readonly FSM_PTT_ITEM_PLAY_END_EVT: 'FSM_PTT_ITEM_PLAY_END_EVT';
    readonly FSM_PTT_CHECK_RESOURCE_EVT: 'FSM_PTT_CHECK_RESOURCE_EVT';
    readonly FSM_PLAY_NEXT_PTT_ITEM_EVT: 'FSM_PLAY_NEXT_PTT_ITEM_EVT';
    readonly FSM_STOP_AND_PLAY_NEXT_EVT: 'FSM_STOP_AND_PLAY_NEXT_EVT';
    readonly FSM_PLAY_END_EVT: 'FSM_PLAY_END_EVT';
    readonly FSM_STOP_EVT: 'FSM_STOP_EVT';
    readonly FSM_PAUSE_PLAY_EVT: 'FSM_PAUSE_PLAY_EVT';
    readonly FSM_RESUME_PLAY_EVT: 'FSM_RESUME_PLAY_EVT';
    readonly FSM_REL_TALK_EVT: 'FSM_REL_TALK_EVT';
    readonly FSM_PTT_CODED_DATA_EVT: 'FSM_PTT_CODED_DATA_EVT';
};
export { mainFsm, pttFsm, fsmEvents, systemWatchdogActor, type MainActor, type MainFsmContext };
