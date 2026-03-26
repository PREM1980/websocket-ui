import { Injectable } from '@angular/core';
import { Socket } from 'ngx-socket-io';

@Injectable({
  providedIn: 'root'
})
export class WebsocketService {
  // Named event streams — one per Socket.IO event
  welcome$             = this.socket.fromEvent<any>('welcome');
  agentStarted$        = this.socket.fromEvent<any>('agent_started');
  agentMessageDelta$   = this.socket.fromEvent<any>('agent_message_delta');
  agentMessage$        = this.socket.fromEvent<any>('agent_message');
  agentDone$           = this.socket.fromEvent<any>('agent_done');
  agentError$          = this.socket.fromEvent<any>('agent_error');
  toolApprovalRequest$ = this.socket.fromEvent<any>('tool_approval_request');
  toolApproved$        = this.socket.fromEvent<any>('tool_approved');
  toolRejected$        = this.socket.fromEvent<any>('tool_rejected');
  sessionCancelled$    = this.socket.fromEvent<any>('session_cancelled');
  error$               = this.socket.fromEvent<any>('error');
  disconnect$          = this.socket.fromEvent<any>('disconnect');

  constructor(private readonly socket: Socket) {}

  runAgent(prompt: string, callbackUrl: string, callbackToken: string): void {
    this.socket.emit('run_agent', { prompt, callback_url: callbackUrl, callback_token: callbackToken });
  }

  approve(): void {
    this.socket.emit('approve', {});
  }

  reject(): void {
    this.socket.emit('reject', {});
  }

  cancelSession(): void {
    this.socket.emit('cancel_session', {});
  }
}
