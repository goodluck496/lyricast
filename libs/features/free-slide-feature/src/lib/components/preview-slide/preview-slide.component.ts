import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnChanges,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Slide } from '@lyri-cast/entities';
import { AssetStorageService } from '@lyri-cast/form';
import { BehaviorSubject } from 'rxjs';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { TextSlidePreviewHelper } from '../../utils/text-slide-preview.helper';

@Component({
  selector: 'lyri-preview-slide',
  standalone: true,
  imports: [CommonModule],
  templateUrl: 'preview-slide.component.html',
  styleUrl: 'preview-slide.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreviewSlideComponent implements OnChanges {
  private assetStorage = inject(AssetStorageService);
  private sanitizer = inject(DomSanitizer);

  slide = input.required<Slide>();
  selected = input(false);

  previewUrl$ = new BehaviorSubject<SafeUrl | null>(null);
  private renderVersion = 0;

  ngOnChanges(changes: SimpleChanges) {
    const change = changes['slide'];
    if (change && (change.firstChange
      || change.previousValue.content !== this.slide().content
      || change.previousValue.previewAssetId !== this.slide().previewAssetId)) {
      const renderVersion = ++this.renderVersion;
      const contentPreviewUrl = TextSlidePreviewHelper.dataUrlFromContent(
        this.slide().content,
        { normalizeLargeSceneFont: true }
      );
      if (contentPreviewUrl) {
        this.previewUrl$.next(
          this.sanitizer.bypassSecurityTrustUrl(contentPreviewUrl)
        );
        return;
      }

      const assetId = this.slide().previewAssetId;
      if (assetId) {
        this.assetStorage.getAssetObjectURL(assetId).then((url) => {
          if (renderVersion !== this.renderVersion) {
            return;
          }

          if (url) {
            this.previewUrl$.next(this.sanitizer.bypassSecurityTrustUrl(url));
          } else {
            this.previewUrl$.next(null);
          }
        });
      } else {
        this.previewUrl$.next(null);
      }
    }
  }
}
