import {
    Component,
    DestroyRef,
    DoCheck,
    ElementRef,
    inject,
    input,
    OnDestroy,
    OnInit,
    output,
    signal,
    viewChild,
    ChangeDetectionStrategy,
} from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { debounce, map, takeUntil, tap, timer } from 'rxjs';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { CommonModule } from '@angular/common';
import { MatInputModule } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
    selector: 'mat-select-filter',
    imports: [CommonModule, FormsModule, ReactiveFormsModule, MatProgressSpinnerModule, MatInputModule],
    templateUrl: './mat-select-filter.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./mat-select-filter.component.scss'],
})
export class MatSelectFilterComponent<T = any> implements OnInit, DoCheck, OnDestroy {
    #fb = inject(FormBuilder);
    #destroyRef = inject(DestroyRef);
    #matSelect = inject(MatSelect, { optional: true });

    readonly input = viewChild<ElementRef<HTMLInputElement>>('input');

    readonly array = input.required<T[]>();
    readonly placeholder = input<string>('Search...');
    readonly color = input<string>();
    readonly displayMember = input<string>();
    readonly showSpinner = input(true);
    readonly noResultsMessage = input('No results');
    readonly hasGroup = input<boolean | string>();
    readonly groupArrayName = input<string>();
    readonly filterDebounceTime = input(0);

    readonly filteredReturn = output<T[]>();

    readonly noResults = signal(false);
    readonly localSpinner = signal(false);

    #selected: unknown;
    #isFiltered = false;
    #allOptions: { value: unknown; label: string }[] = [];

    filteredItems: T[] = [];

    searchForm = this.#fb.group({
        filterValue: '',
    });

    ngOnInit(): void {
        this.#keepHiddenSelection();
        this.#showHiddenSelection();

        this.#matSelect?.openedChange.pipe(takeUntilDestroyed(this.#destroyRef)).subscribe((opened) => {
            if (opened) {
                this.input()?.nativeElement.focus();
                // nothing is filtered out yet, so remember the text of every option
                this.#allOptions = this.#matSelect!.options.map(({ value, viewValue }) => ({
                    value,
                    label: viewValue,
                }));
            } else if (this.searchForm.dirty) {
                // while options are filtered out, mat-select cannot show the ones
                // that are selected, and without any options it does not even open
                this.searchForm.reset({ filterValue: '' });
            }
        });

        this.searchForm.valueChanges
            .pipe(
                // an empty text shows the whole list right away
                debounce(({ filterValue }) => timer(filterValue ? this.filterDebounceTime() : 0)),
                tap(() => this.localSpinner.set(true)),
                map((changes) => changes.filterValue?.toLowerCase()),
                takeUntilDestroyed(this.#destroyRef),
            )
            .subscribe((userInputLowerCase) => {
                if (userInputLowerCase) {
                    this.#filterArray(userInputLowerCase);

                    // NO RESULTS VALIDATION
                    this.noResults.set(this.filteredItems.length === 0);
                } else {
                    this.filteredItems = this.array().slice();
                    this.noResults.set(false);
                }

                this.#isFiltered = !!userInputLowerCase;
                this.filteredReturn.emit(this.filteredItems);
                timer(2000)
                    .pipe(takeUntil(this.searchForm.valueChanges))
                    .subscribe(() => this.localSpinner.set(false));
            });
    }

    ngDoCheck(): void {
        // remembered here, because mat-select has already replaced it when it emits valueChange
        this.#selected = this.#matSelect?.value;
    }

    ngOnDestroy(): void {
        // give the whole list back, in case the parent stays
        if (this.searchForm.value.filterValue) {
            this.filteredReturn.emit(this.array());
        }
    }

    #keepHiddenSelection(): void {
        const select = this.#matSelect;
        if (!select?.multiple) {
            return;
        }

        // mat-select builds the new value only from the options it can see, so it loses the selected ones
        // which are filtered out. We add them back just before the value is sent to anyone.
        const { valueChange } = select;
        // Keep the original method for teardown and pass its receiver explicitly below.
        // oxlint-disable-next-line typescript/unbound-method
        const emit = valueChange.emit;
        valueChange.emit = (value: unknown[]) => {
            if (this.searchForm.value.filterValue && Array.isArray(this.#selected)) {
                value.unshift(...this.#selected.filter((item) => !this.#hasOption(select, item)));
            }
            emit.call(valueChange, value);
        };
        this.#destroyRef.onDestroy(() => (valueChange.emit = emit));
    }

    #showHiddenSelection(): void {
        const select = this.#matSelect;
        if (!select) {
            return;
        }

        // mat-select also builds its text only from the options it can see, so while filtering we do it instead:
        // triggerValue is that text, and empty tells whether there is any
        const original = (name: 'triggerValue' | 'empty') => Reflect.get(MatSelect.prototype, name, select);
        Object.defineProperties(select, {
            triggerValue: {
                configurable: true,
                get: () => (this.#isFiltered ? this.#selectedLabels(select).join(', ') : original('triggerValue')),
            },
            empty: {
                configurable: true,
                get: () => (this.#isFiltered ? this.#selectedLabels(select).length === 0 : original('empty')),
            },
        });
        this.#destroyRef.onDestroy(() => {
            Reflect.deleteProperty(select, 'triggerValue');
            Reflect.deleteProperty(select, 'empty');
        });
    }

    #selectedLabels(select: MatSelect): string[] {
        const selected: unknown[] = select.multiple ? (select.value ?? []) : [select.value];
        return this.#allOptions
            .filter((option) => selected.some((value) => value != null && this.#isSame(select, option.value, value)))
            .map((option) => option.label);
    }

    #hasOption(select: MatSelect, value: unknown): boolean {
        return select.options.some((option) => this.#isSame(select, option.value, value));
    }

    #isSame(select: MatSelect, optionValue: unknown, value: unknown): boolean {
        return optionValue === value || (optionValue != null && select.compareWith(optionValue, value));
    }

    #filterArray(userInputLowerCase: string): void {
        // IF THE DISPLAY MEMBER INPUT IS SET, WE CHECK THE SPECIFIC PROPERTY
        if (!this.displayMember()) {
            this.filteredItems = this.array().filter((name: any) => this.#matches(name, userInputLowerCase));
            return;
        }

        if (this.hasGroup() && this.groupArrayName() && this.displayMember()) {
            this.filteredItems = this.array()
                .map((element: any) => {
                    const objCopy = { ...element };
                    objCopy[this.groupArrayName()!] = (objCopy[this.groupArrayName()!] ?? []).filter((groupItem: any) =>
                        this.#matches(groupItem[this.displayMember()!], userInputLowerCase),
                    );
                    return objCopy;
                })
                .filter((element: any) => element[this.groupArrayName()!].length > 0);
            return;
        }

        // OTHERWISE, WE CHECK THE ENTIRE STRING
        this.filteredItems = this.array().filter((item: any) =>
            this.#matches(item[this.displayMember()!], userInputLowerCase),
        );
    }

    #matches(label: string | number | null | undefined, userInputLowerCase: string): boolean {
        // the label can also be a number, or missing
        return String(label ?? '')
            .toLowerCase()
            .includes(userInputLowerCase);
    }

    handleKeydown(event: KeyboardEvent): void {
        // KEEP THE KEYS USED FOR TYPING AWAY FROM MAT-SELECT, WHICH WOULD CHANGE THE ACTIVE OPTION
        // (KEYS THAT TYPE A CHARACTER HAVE A NAME OF ONE CHARACTER)
        if (event.key?.length === 1 || event.key === 'Home' || event.key === 'End') {
            event.stopPropagation();
        }
    }
}
