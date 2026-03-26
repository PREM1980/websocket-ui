export interface Event {
    eventType: string;
    timestamp: Date;
    payload: any;
}

export interface ToolApprovalEvent extends Event {
    toolName: string;
    toolInput: any;
    approvalStatus: boolean;
}

export interface AgentMessageEvent extends Event {
    message: string;
}

export interface AgentErrorEvent extends Event {
    errorMessage: string;
}