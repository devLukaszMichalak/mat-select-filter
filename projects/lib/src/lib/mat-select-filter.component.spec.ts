import {
    Component,
    NgModule,
    provideZoneChangeDetection,
    provideZonelessChangeDetection,
    signal,
    viewChild,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatSelectFilterComponent, MatSelectFilterModule } from '../public_api';

const CARS = ['volvo', 'saab', 'audi'];

@Component({
    imports: [MatSelectModule, MatSelectFilterComponent, ReactiveFormsModule],
    template: `
        @if (visible()) {
            <mat-select
                [multiple]="multiple"
                [formControl]="control"
                [compareWith]="compareWith"
                (valueChange)="valueChanges.push(copy($event))"
            >
                @if (withFilter()) {
                    <mat-select-filter
                        [array]="items"
                        [displayMember]="displayMember"
                        [filterDebounceTime]="debounce()"
                        (filteredReturn)="emitted.push($event); filtered.set($event)"
                    />
                }
                @if (withEmptyOption) {
                    <mat-option [value]="null">none</mat-option>
                }
                @for (item of filtered(); track item) {
                    <mat-option [value]="item">{{ item?.name ?? item }}</mat-option>
                }
            </mat-select>
        }
    `,
})
class SelectHost {
    multiple = false;
    withEmptyOption = false;
    items: any[] = CARS;
    displayMember?: string;
    compareWith = (a: any, b: any) => a === b;
    readonly control = new FormControl<any>(null);
    readonly visible = signal(true);
    readonly withFilter = signal(true);
    readonly debounce = signal(0);
    readonly filtered = signal<any[]>([]);
    readonly emitted: any[][] = [];
    readonly valueChanges: any[] = [];
    readonly select = viewChild.required(MatSelect);

    copy(value: any): any {
        return Array.isArray(value) ? [...value] : value;
    }
}

@Component({
    imports: [MatSelectModule, MatSelectFilterComponent],
    template: `
        <mat-select multiple [value]="value()" (valueChange)="value.set(copy($event))">
            <mat-select-filter [array]="items" (filteredReturn)="filtered.set($event)" />
            @for (item of filtered(); track item) {
                <mat-option [value]="item">{{ item }}</mat-option>
            }
        </mat-select>
    `,
})
class ValueHost {
    readonly items = CARS;
    readonly filtered = signal(CARS);
    readonly value = signal(['volvo']);
    readonly select = viewChild.required(MatSelect);

    copy(value: string[]): string[] {
        return [...value];
    }
}

@Component({
    imports: [MatSelectModule, MatSelectFilterComponent, FormsModule],
    template: `
        <mat-select [(ngModel)]="value">
            <mat-select-filter
                [array]="groups"
                [hasGroup]="true"
                groupArrayName="options"
                displayMember="name"
                (filteredReturn)="filtered.set($event)"
            />
            @for (group of filtered(); track group.label) {
                <mat-optgroup [label]="group.label">
                    @for (option of group.options; track option) {
                        <mat-option [value]="option.name">{{ option.name }}</mat-option>
                    }
                </mat-optgroup>
            }
        </mat-select>
    `,
})
class GroupHost {
    readonly groups: any[] = [
        { label: 'Swedish', options: [{ name: 'Volvo' }, { name: 'Saab' }] },
        { label: 'German', options: [{ name: 'Audi' }] },
        { label: 'Empty', options: null },
    ];
    readonly filtered = signal(this.groups);
    readonly value = signal('Volvo');
    readonly select = viewChild.required(MatSelect);
}

@Component({
    standalone: false,
    template: `<mat-select-filter [array]="items" (filteredReturn)="filtered = $event" />`,
})
class ModuleHost {
    readonly items = CARS;
    filtered: string[] = [];
}

@NgModule({ declarations: [ModuleHost], imports: [MatSelectFilterModule] })
class HostModule {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const input = () => document.querySelector<HTMLInputElement>('.mat-filter-input')!;
const options = () => Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
const optionTexts = () => options().map((option) => option.textContent!.trim());
const triggerText = () => document.querySelector('.mat-mdc-select-trigger')!.textContent!.trim();

// every test runs in both kinds of applications
describe.each([
    ['zoneless', provideZonelessChangeDetection],
    ['zone.js', provideZoneChangeDetection],
])('MatSelectFilterComponent (%s)', (mode, provideChangeDetection) => {
    beforeAll(async () => {
        if (mode === 'zone.js') {
            await import('zone.js');
        }
    });

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideChangeDetection()] });
    });

    async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
        fixture.autoDetectChanges();
        await wait(10);
        // with zone.js the fixture is stable only after the spinner disappears, so do not wait for that
        await Promise.race([fixture.whenStable(), wait(20)]);
    }

    async function create(setup?: (host: SelectHost) => void): Promise<ComponentFixture<SelectHost>> {
        const fixture = TestBed.createComponent(SelectHost);
        setup?.(fixture.componentInstance);
        fixture.componentInstance.filtered.set(fixture.componentInstance.items);
        await settle(fixture);
        return fixture;
    }

    async function open(fixture: ComponentFixture<{ select: () => MatSelect }>): Promise<void> {
        fixture.componentInstance.select().open();
        await settle(fixture);
    }

    async function close(fixture: ComponentFixture<{ select: () => MatSelect }>): Promise<void> {
        fixture.componentInstance.select().close();
        await settle(fixture);
    }

    async function type(fixture: ComponentFixture<unknown>, text: string): Promise<void> {
        input().value = text;
        input().dispatchEvent(new Event('input', { bubbles: true }));
        await settle(fixture);
    }

    async function click(fixture: ComponentFixture<unknown>, text: string): Promise<void> {
        options()
            .find((option) => option.textContent!.trim() === text)!
            .click();
        await settle(fixture);
    }

    describe('filtering', () => {
        it('should ignore the letter case', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'VOL');
            expect(optionTexts()).toEqual(['volvo']);
        });

        it('should show all options again when the text is cleared', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'vol');
            await type(fixture, '');
            expect(optionTexts()).toEqual(CARS);
        });

        it('should show a message when nothing matches', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'xyz');
            expect(document.querySelector('.no-results-message')!.textContent!.trim()).toBe('No results');
        });

        it('should accept numbers', async () => {
            const fixture = await create((host) => (host.items = [10, 21, 30]));
            await open(fixture);
            await type(fixture, '1');
            expect(optionTexts()).toEqual(['10', '21']);
        });

        it('should accept objects with a missing or numeric label', async () => {
            const fixture = await create((host) => {
                host.items = [{ name: 'alpha' }, { name: null }, {}, { name: 12 }];
                host.displayMember = 'name';
            });
            await open(fixture);
            await type(fixture, 'al');
            expect(fixture.componentInstance.filtered()).toEqual([{ name: 'alpha' }]);
            await type(fixture, '12');
            expect(fixture.componentInstance.filtered()).toEqual([{ name: 12 }]);
        });

        it('should filter the options of groups', async () => {
            const fixture = TestBed.createComponent(GroupHost);
            await settle(fixture);
            await open(fixture);
            await type(fixture, 'saab');
            expect(fixture.componentInstance.filtered()).toEqual([{ label: 'Swedish', options: [{ name: 'Saab' }] }]);
            expect(triggerText()).toBe('Volvo');
            await click(fixture, 'Saab');
            expect(fixture.componentInstance.value()).toBe('Saab');
            expect(triggerText()).toBe('Saab');
            await open(fixture);
            expect(optionTexts()).toEqual(['Volvo', 'Saab', 'Audi']);
        });
    });

    describe('debounce', () => {
        it('should wait for the current filterDebounceTime', async () => {
            const fixture = await create();
            fixture.componentInstance.debounce.set(300);
            await open(fixture);
            await type(fixture, 'vol');
            expect(optionTexts()).toEqual(CARS);
            await wait(350);
            await settle(fixture);
            expect(optionTexts()).toEqual(['volvo']);
        });
    });

    describe('opening and closing', () => {
        it('should focus the input each time, without moving the mouse', async () => {
            const fixture = await create();
            for (let i = 0; i < 2; i++) {
                await open(fixture);
                expect(document.activeElement).toBe(input());
                await close(fixture);
            }
        });

        it('should clear the filter, so that the selected value stays visible', async () => {
            const fixture = await create((host) => host.control.setValue('volvo'));
            await open(fixture);
            await type(fixture, 'saab');
            await close(fixture);
            expect(triggerText()).toBe('volvo');
            await open(fixture);
            expect(input().value).toBe('');
            expect(optionTexts()).toEqual(CARS);
        });

        it('should open again after a search without results', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'xyz');
            await close(fixture);
            await open(fixture);
            expect(optionTexts()).toEqual(CARS);
        });

        it('should open again right after clearing a search without results', async () => {
            const fixture = await create((host) => host.debounce.set(300));
            await open(fixture);
            await type(fixture, 'xyz');
            await wait(350);
            await settle(fixture);
            expect(optionTexts()).toEqual([]);
            await type(fixture, '');
            await close(fixture);
            await open(fixture);
            expect(optionTexts()).toEqual(CARS);
        });

        it('should not apply a text still being debounced', async () => {
            const fixture = await create((host) => host.debounce.set(300));
            await open(fixture);
            await type(fixture, 'xyz');
            await close(fixture);
            await wait(350);
            expect(fixture.componentInstance.emitted).toEqual([CARS]);
        });

        it('should not emit when nothing was typed', async () => {
            const fixture = await create();
            await open(fixture);
            await close(fixture);
            expect(fixture.componentInstance.emitted).toEqual([]);
        });
    });

    describe('destroying', () => {
        it('should not fail and should leave no document listeners', async () => {
            const listen = vi.spyOn(document, 'addEventListener');
            const fixture = await create();
            expect(listen.mock.calls.map(([name]) => name)).not.toContain('mousemove');
            await open(fixture);
            await type(fixture, 'vol');
            fixture.componentInstance.visible.set(false);
            await settle(fixture);
            expect(document.querySelector('.mat-filter')).toBeNull();
            fixture.componentInstance.visible.set(true);
            await settle(fixture);
            await open(fixture);
            expect(optionTexts()).toEqual(CARS);
        });

        it('should leave a working select when only the filter is removed', async () => {
            const fixture = await create((host) => {
                host.multiple = true;
                host.control.setValue(['volvo']);
            });
            await open(fixture);
            await type(fixture, 'saab');
            fixture.componentInstance.withFilter.set(false);
            await settle(fixture);
            expect(optionTexts()).toEqual(CARS);

            // the options are now up to the application, so the filter must not bring back "volvo"
            fixture.componentInstance.filtered.set(['bmw', 'fiat']);
            await settle(fixture);
            await click(fixture, 'bmw');
            expect(fixture.componentInstance.control.value).toEqual(['bmw']);
            expect(triggerText()).toBe('bmw');
        });
    });

    describe('keyboard', () => {
        it.each(['a', 'ł', '-', ' ', 'Home', 'End'])('should keep "%s" in the input', async (key) => {
            const fixture = await create();
            await open(fixture);
            const event = new KeyboardEvent('keydown', { key, bubbles: true });
            const stop = vi.spyOn(event, 'stopPropagation');
            input().dispatchEvent(event);
            expect(stop).toHaveBeenCalled();
        });

        it.each(['ArrowDown', 'Enter', 'Escape', 'Tab'])('should pass "%s" to mat-select', async (key) => {
            const fixture = await create();
            await open(fixture);
            const event = new KeyboardEvent('keydown', { key, bubbles: true });
            const stop = vi.spyOn(event, 'stopPropagation');
            input().dispatchEvent(event);
            expect(stop).not.toHaveBeenCalled();
        });
    });

    describe('text of the select while filtering', () => {
        it('should show all selected values', async () => {
            const fixture = await create((host) => {
                host.multiple = true;
                host.control.setValue(['volvo']);
            });
            await open(fixture);
            await type(fixture, 'saab');
            expect(triggerText()).toBe('volvo');
            await click(fixture, 'saab');
            expect(triggerText()).toBe('volvo, saab');
            await type(fixture, 'xyz');
            expect(triggerText()).toBe('volvo, saab');
            await type(fixture, 'volvo');
            await click(fixture, 'volvo');
            expect(triggerText()).toBe('saab');
            await close(fixture);
            expect(triggerText()).toBe('saab');
        });

        it('should show the value of a single select', async () => {
            const fixture = await create((host) => host.control.setValue('volvo'));
            await open(fixture);
            await type(fixture, 'saab');
            expect(triggerText()).toBe('volvo');
            await click(fixture, 'saab');
            expect(triggerText()).toBe('saab');
        });

        it('should show the names of objects', async () => {
            const fixture = await create((host) => {
                host.items = [
                    { id: 1, name: 'alpha' },
                    { id: 2, name: 'beta' },
                ];
                host.displayMember = 'name';
                host.withEmptyOption = true;
                host.compareWith = (a, b) => a.id === b.id;
                host.control.setValue({ id: 1 });
            });
            await open(fixture);
            await type(fixture, 'beta');
            expect(triggerText()).toBe('alpha');
            // compareWith would fail for an empty value
            fixture.componentInstance.control.setValue(null);
            await settle(fixture);
            expect(triggerText()).toBe('');
        });

        it('should follow changes made by the application', async () => {
            const fixture = await create((host) => host.control.setValue('volvo'));
            await open(fixture);
            await type(fixture, 'saab');
            fixture.componentInstance.control.setValue('audi');
            await settle(fixture);
            expect(triggerText()).toBe('audi');
            fixture.componentInstance.control.setValue(null);
            await settle(fixture);
            expect(triggerText()).toBe('');
            expect(fixture.componentInstance.select().empty).toBe(true);
        });
    });

    describe('single selection', () => {
        it('should select a found option and close', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'aud');
            await click(fixture, 'audi');
            expect(fixture.componentInstance.control.value).toBe('audi');
            expect(fixture.componentInstance.valueChanges).toEqual(['audi']);
            expect(fixture.componentInstance.select().panelOpen).toBe(false);
            expect(triggerText()).toBe('audi');
        });

        it('should select a found option with the keyboard', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'a');
            for (const [key, keyCode] of [
                ['ArrowDown', 40],
                ['Enter', 13],
            ] as const) {
                input().dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true }));
            }
            await settle(fixture);
            expect(fixture.componentInstance.control.value).toBe('audi');
        });

        it('should not change the value by searching', async () => {
            const fixture = await create((host) => host.control.setValue('volvo'));
            await open(fixture);
            await type(fixture, 'saab');
            await type(fixture, 'xyz');
            await close(fixture);
            expect(fixture.componentInstance.control.value).toBe('volvo');
            expect(fixture.componentInstance.control.dirty).toBe(false);
            expect(fixture.componentInstance.valueChanges).toEqual([]);
        });
    });

    describe('multiple selection', () => {
        async function openMultiple(value: any[], setup?: (host: SelectHost) => void) {
            const fixture = await create((host) => {
                host.multiple = true;
                host.control.setValue(value);
                setup?.(host);
            });
            await open(fixture);
            return fixture;
        }

        it('should keep the selected values hidden by the filter', async () => {
            const fixture = await openMultiple(['volvo']);
            await type(fixture, 'saab');
            await click(fixture, 'saab');
            await type(fixture, 'audi');
            await click(fixture, 'audi');
            expect(fixture.componentInstance.control.value).toEqual(['volvo', 'saab', 'audi']);
            await close(fixture);
            expect(triggerText()).toBe('volvo, saab, audi');
        });

        it('should give the whole value to every listener, once', async () => {
            const fixture = await openMultiple(['volvo']);
            await type(fixture, 'saab');
            await click(fixture, 'saab');
            expect(fixture.componentInstance.valueChanges).toEqual([['volvo', 'saab']]);
        });

        it('should start without a value', async () => {
            const fixture = await openMultiple(null as any);
            await type(fixture, 'saab');
            expect(triggerText()).toBe('');
            await click(fixture, 'saab');
            expect(fixture.componentInstance.control.value).toEqual(['saab']);
        });

        it('should keep all values when selecting without a filter', async () => {
            const fixture = await openMultiple(['volvo']);
            await click(fixture, 'audi');
            expect(fixture.componentInstance.control.value).toEqual(['volvo', 'audi']);
            await click(fixture, 'volvo');
            expect(fixture.componentInstance.control.value).toEqual(['audi']);
        });

        it('should work with a value that is copied by the parent', async () => {
            const fixture = TestBed.createComponent(ValueHost);
            await settle(fixture);
            await open(fixture);
            for (const car of ['saab', 'audi', 'volvo']) {
                await type(fixture, car);
                await click(fixture, car);
            }
            expect(fixture.componentInstance.value()).toEqual(['saab', 'audi']);
        });

        it('should deselect a visible value', async () => {
            const fixture = await openMultiple(['volvo', 'saab']);
            await type(fixture, 'saab');
            await click(fixture, 'saab');
            expect(fixture.componentInstance.control.value).toEqual(['volvo']);
        });

        it('should not bring back values removed by the application', async () => {
            const fixture = await openMultiple(['volvo', 'audi']);
            await type(fixture, 'saab');
            fixture.componentInstance.control.setValue([]);
            await settle(fixture);
            await click(fixture, 'saab');
            expect(fixture.componentInstance.control.value).toEqual(['saab']);
        });

        it('should compare the values with compareWith', async () => {
            const fixture = await openMultiple([{ id: 1 }, { id: 2 }], (host) => {
                host.items = [
                    { id: 1, name: 'alpha' },
                    { id: 2, name: 'beta' },
                ];
                host.displayMember = 'name';
                host.withEmptyOption = true;
                host.compareWith = (a, b) => a.id === b.id;
            });
            await type(fixture, 'alpha');
            await click(fixture, 'alpha');
            expect(fixture.componentInstance.control.value).toEqual([{ id: 2 }]);
        });

        it('should deselect a visible empty option', async () => {
            const fixture = await openMultiple(['volvo'], (host) => (host.withEmptyOption = true));
            await type(fixture, 'saab');
            await click(fixture, 'none');
            expect(fixture.componentInstance.control.value).toEqual(['volvo', null]);
            await click(fixture, 'none');
            expect(fixture.componentInstance.control.value).toEqual(['volvo']);
        });
    });

    describe('inputs', () => {
        async function createFilter(inputs: Record<string, unknown> = {}) {
            const fixture = TestBed.createComponent<MatSelectFilterComponent>(MatSelectFilterComponent);
            const emitted: any[][] = [];
            fixture.componentInstance.filteredReturn.subscribe((items) => emitted.push(items));
            const set = async (values: Record<string, unknown>) => {
                Object.entries(values).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
                await settle(fixture);
            };
            await set({ array: CARS, ...inputs });
            return { fixture, emitted, set };
        }

        it('should use the placeholder', async () => {
            const { set } = await createFilter();
            expect(input().placeholder).toBe('Search...');
            await set({ placeholder: 'Find a car' });
            expect(input().placeholder).toBe('Find a car');
        });

        it('should use the noResultsMessage', async () => {
            const { fixture } = await createFilter({ noResultsMessage: 'Nothing' });
            await type(fixture, 'xyz');
            expect(document.querySelector('.no-results-message')!.textContent!.trim()).toBe('Nothing');
            await type(fixture, 'vol');
            expect(document.querySelector('.no-results-message')).toBeNull();
        });

        it('should set the background only when there is a color', async () => {
            const { set } = await createFilter();
            const bar = document.querySelector<HTMLElement>('.mat-filter')!;
            expect(bar.style.backgroundColor).toBe('');
            await set({ color: 'red' });
            expect(bar.style.backgroundColor).toBe('red');
        });

        it('should show the spinner for two seconds', async () => {
            const { fixture } = await createFilter();
            expect(document.querySelector('.spinner')).toBeNull();
            await type(fixture, 'vol');
            expect(document.querySelector('.spinner')).not.toBeNull();
            await wait(1500);
            expect(document.querySelector('.spinner')).not.toBeNull();
            await wait(700);
            await settle(fixture);
            expect(document.querySelector('.spinner')).toBeNull();
        });

        it('should not show the spinner when showSpinner is false', async () => {
            const { fixture } = await createFilter({ showSpinner: false });
            await type(fixture, 'vol');
            expect(document.querySelector('.spinner')).toBeNull();
        });

        it.each([
            ['a string', { hasGroup: 'true', groupArrayName: 'options' }, 1],
            ['false', { hasGroup: false, groupArrayName: 'options' }, 0],
            ['set without groupArrayName', { hasGroup: true }, 0],
        ])('should accept hasGroup being %s', async (_name, inputs, results) => {
            const array = [{ name: 'Swedish', options: [{ name: 'Volvo' }] }];
            const { fixture, emitted } = await createFilter({ array, displayMember: 'name', ...inputs });
            await type(fixture, 'volvo');
            expect(emitted).toHaveLength(1);
            expect(emitted[0]).toHaveLength(results);
        });

        it('should search in a replaced array, without emitting before', async () => {
            const { fixture, emitted, set } = await createFilter();
            await type(fixture, 'a');
            await set({ array: ['bmw', 'fiat'] });
            expect(emitted).toEqual([['saab', 'audi']]);
            await type(fixture, 'fi');
            await type(fixture, '');
            expect(emitted.slice(1)).toEqual([['fiat'], ['bmw', 'fiat']]);
        });
    });

    it('should work through MatSelectFilterModule', async () => {
        TestBed.configureTestingModule({ imports: [HostModule] });
        const fixture = TestBed.createComponent(ModuleHost);
        await settle(fixture);
        await type(fixture, 'saab');
        expect(fixture.componentInstance.filtered).toEqual(['saab']);
    });
});
