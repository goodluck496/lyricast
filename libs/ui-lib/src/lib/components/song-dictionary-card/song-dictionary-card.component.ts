import { CommonModule } from '@angular/common';
import { Component, EventEmitter, inject, Input, Output } from '@angular/core';
import { CardModule } from 'primeng/card';
import { BadgeModule } from 'primeng/badge';
import { TooltipModule } from 'primeng/tooltip';
import { SongDatabaseInfoDto } from '@lyri-cast/entities';
import { I18nService, TranslatePipe } from '@lyri-cast/common-browser';

@Component({
  standalone: true,
  selector: 'lyri-song-dictionary-card',
  imports: [CommonModule, CardModule, BadgeModule, TooltipModule, TranslatePipe],
  templateUrl: './song-dictionary-card.component.html',
  styleUrl: './song-dictionary-card.component.scss',
})
export class SongDictionaryCardComponent {
  private readonly i18n = inject(I18nService);

  @Input({ required: true }) db!: SongDatabaseInfoDto;
  @Input() clickable = false;
  @Input() size: 'sm' | 'md' = 'md';
  @Input() countLabel?: string;
  @Input() countKind: 'songs' | 'books' = 'songs';

  @Output() cardClick = new EventEmitter<void>();

  actionsHovered = false;

  get resolvedCountUnit(): string {
    if (this.countLabel) {
      return this.countLabel;
    }
    return this.i18n.t(
      this.countKind === 'books'
        ? 'dictionaries.booksUnit'
        : 'dictionaries.songsUnit'
    );
  }

  get resolvedCountLabel(): string {
    if (this.countLabel === 'книг' || this.countKind === 'books') {
      return this.i18n.t('dictionaries.booksLabel');
    }
    return this.i18n.t('dictionaries.songsLabel');
  }

  onClick(): void {
    if (!this.clickable) return;
    this.cardClick.emit();
  }

  formatDate(dateString: string): string {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return dateString;
    const locale = this.i18n.language();
    return `${date.toLocaleDateString(locale)} ${date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`;
  }
}
