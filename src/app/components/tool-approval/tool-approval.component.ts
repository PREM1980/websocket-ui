import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { WebsocketService } from '../../services/websocket.service';

@Component({
  selector: 'app-tool-approval',
  templateUrl: './tool-approval.component.html',
  styleUrls: ['./tool-approval.component.scss']
})
export class ToolApprovalComponent implements OnInit, OnDestroy {
  pendingApproval: any = null;

  private readonly destroy$ = new Subject<void>();

  constructor(private readonly websocketService: WebsocketService) {}

  ngOnInit(): void {
    this.websocketService.toolApprovalRequest$.pipe(takeUntil(this.destroy$)).subscribe((msg: any) => {
      this.pendingApproval = msg;
    });

    // Clear the approval UI once the server confirms the outcome
    this.websocketService.toolApproved$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.pendingApproval = null;
    });

    this.websocketService.toolRejected$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.pendingApproval = null;
    });
  }

  get formattedToolInput(): string {
    return JSON.stringify(this.pendingApproval?.tool_input ?? {}, null, 2);
  }

  approveTool(): void {
    this.websocketService.approve();
    this.pendingApproval = null;
  }

  rejectTool(): void {
    this.websocketService.reject();
    this.pendingApproval = null;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
