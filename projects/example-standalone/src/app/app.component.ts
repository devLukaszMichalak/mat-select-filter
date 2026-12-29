import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatFormField, MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';

import { MatSelectFilterComponent } from '../../../lib/src/lib/mat-select-filter.component';

@Component({
    selector: 'app-root',
    imports: [MatFormField, ReactiveFormsModule, MatFormFieldModule, MatSelectModule, MatSelectFilterComponent],
    templateUrl: './app.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './app.component.scss',
})
export class AppComponent {
    variables: string[] = ['volvo', 'saab', 'mercedes', 'audi'];
    filteredVariables: string[] = this.variables;
}
