import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@lyri-cast/common-browser';
import { SongDictionariesManagerComponent } from '../../components/song-dictionaries-manager/song-dictionaries-manager.component';

@Component({
  selector: 'lyri-dictionaries-page',
  standalone: true,
  imports: [CommonModule, TranslatePipe, SongDictionariesManagerComponent],
  templateUrl: './song-dictionaries-page.component.html',
  styleUrl: './song-dictionaries-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SongDictionariesPageComponent {}
