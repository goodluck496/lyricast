import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@lyri-cast/common-browser';
import { AuthOverlayService } from './auth-overlay.service';

@Component({
  selector: 'app-auth-overlay',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  templateUrl: './auth-overlay.component.html',
  styleUrl: './auth-overlay.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthOverlayComponent {
  private readonly authOverlayService = inject(AuthOverlayService);

  readonly isVisible$ = this.authOverlayService.isVisible$;
  readonly isLoading$ = this.authOverlayService.isLoading$;
  readonly error$ = this.authOverlayService.error$;

  loginWithGoogle(): void {
    void this.authOverlayService.loginWithGoogle();
  }

  onCancel(): void {
    this.authOverlayService.cancel();
  }
}
