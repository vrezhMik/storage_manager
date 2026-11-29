<?php

namespace App\Services;

use Carbon\CarbonImmutable;

/**
 * Answers for a company marked "demo" (DbEntry is_demo): invented but realistic
 * data in the same shapes the real 1C methods return, so the whole terminal
 * can be shown without any customer's numbers. The same day gives the same numbers.
 */
class DemoOneC
{
    public const STORES = ['Կենտրոն', 'Արաբկիր', 'Կոմիտաս', 'Մալաթիա', 'Դավթաշեն'];

    private const STORE_WEIGHT = [1.0, 0.7, 0.52, 0.4, 0.28];

    public const CUSTOMERS = [
        'Արարատ Մարկետ ՍՊԸ', 'Գրանդ Թրեյդ ՍՊԸ', 'Սևան Ֆուդ ՍՊԸ', 'Ալֆա Դիստրիբյուշն ՍՊԸ', 'Վերնիսաժ ՍՊԸ',
        'Էկո Հոմ ՍՊԸ', 'Մեգա Բիլդ ՍՊԸ', 'Զովք ՍՊԸ', 'Նոր Լույս ՍՊԸ', 'Արևիկ Սուպերմարկետ',
    ];

    public const MANAGERS = ['Արամ Հ.', 'Լիլիթ Ս.', 'Դավիթ Մ.', 'Անի Կ.'];

    public const SUPPLIERS = [
        ['00-0001', 'Գլոբալ Իմպորտ ՍՊԸ'], ['00-0002', 'Արարատ Ֆուդ ՍՊԸ'], ['00-0003', 'Սևան Կաթ ՍՊԸ'],
        ['00-0004', 'Մեգա Դիստրիբյուշն ՍՊԸ'], ['00-0005', 'Էկո Պաք ՍՊԸ'],
    ];

    // [code, barcode, name, unit, price, cost share, supplier index]
    public const ITEMS = [
        ['D-101', '4850001000011', 'Կաթ 3.2% 1լ', 'հատ', 520, 0.74, 2],
        ['D-102', '4850001000028', 'Սուրճ աղացած 250գ', 'հատ', 2450, 0.68, 0],
        ['D-103', '4850001000035', 'Պանիր Լոռի 1կգ', 'կգ', 3900, 0.71, 2],
        ['D-104', '4850001000042', 'Ձեթ արևածաղկի 1լ', 'հատ', 1150, 0.79, 1],
        ['D-105', '4850001000059', 'Մածուն 500գ', 'հատ', 480, 0.7, 2],
        ['D-106', '4850001000066', 'Շոկոլադ կաթնային 100գ', 'հատ', 690, 0.62, 0],
        ['D-107', '4850001000073', 'Թեյ սև 100 տոպրակ', 'հատ', 1850, 0.6, 0],
        ['D-108', '4850001000080', 'Հանքային ջուր 1.5լ', 'հատ', 330, 0.66, 1],
        ['D-109', '4850001000097', 'Կարագ 82% 180գ', 'հատ', 1600, 0.77, 2],
        ['D-110', '4850001000103', 'Ձու 10 հատ', 'տուփ', 1050, 0.8, 1],
        ['D-111', '4850001000110', 'Լվացքի փոշի 3կգ', 'հատ', 4700, 0.65, 3],
        ['D-112', '4850001000127', 'Բրինձ 1կգ', 'կգ', 980, 0.72, 1],
        ['D-113', '4850001000134', 'Հյութ խնձորի 1լ', 'հատ', 750, 0.64, 1],
        ['D-114', '4850001000141', 'Մակարոն 500գ', 'հատ', 560, 0.69, 1],
        ['D-115', '4850001000158', 'Գաթա տնական', 'հատ', 1300, 0.55, 4],
        ['D-116', '4850001000165', 'Աման լվանալու հեղուկ 1լ', 'հատ', 890, 0.63, 3],
        ['D-117', '4850001000172', 'Թղթե անձեռոցիկ', 'տուփ', 420, 0.58, 4],
        ['D-118', '4850001000189', 'Հնդկաձավար 900գ', 'հատ', 870, 0.7, 1],
        ['D-119', '4850001000196', 'Լավաշ', 'հատ', 250, 0.6, 4],
        ['D-120', '4850001000202', 'Կոնյակ 5 տարի 0.5լ', 'հատ', 7900, 0.57, 0],
    ];

    /** @return array<mixed>|null null = this report has no demo answer */
    public static function answer(string $type, array $q): ?array
    {
        $today = CarbonImmutable::today();
        $date = fn (string $key) => isset($q[$key]) && preg_match('/^\d{2}\.\d{2}\.\d{4}$/', (string) $q[$key])
            ? CarbonImmutable::createFromFormat('d.m.Y', (string) $q[$key])->startOfDay()
            : $today;

        return match ($type) {
            'orders', 'purchases' => self::documents($type === 'orders'),
            'price check' => self::priceCheck((string) ($q['Barcode'] ?? '')),
            'sales', 'sales by warehouse' => self::sales($date('Datestart'), $date('Date')),
            'debts' => self::debts(),
            'dashboard' => self::dashboard($date('Date')),
            'frozen stock' => self::frozen($date('Date'), (int) ($q['Days'] ?? 60)),
            'abc' => self::abc($date('Datestart'), $date('Date')),
            'overdue debts' => self::overdue($date('Date')),
            'sales monthly' => self::salesMonthly($date('Datestart'), $date('Date'), (string) ($q['GroupBy'] ?? ''), (string) ($q['Partner'] ?? '')),
            'retail plan' => self::retailPlan($date('Date')),
            'retail suppliers' => self::retailSuppliers($date('Date'), (int) ($q['Days'] ?? 90)),
            'supplier list' => ['Suppliers' => array_map(fn ($s) => ['Code' => $s[0], 'Name' => $s[1]], self::SUPPLIERS), 'ErrorMessage' => '200'],
            'supplier order' => self::supplierOrder((string) ($q['Supplier'] ?? ''), (int) ($q['Days'] ?? 30)),
            'stock' => self::stock((string) ($q['Codes'] ?? '')),
            'partners' => array_map(fn ($name, $i) => ['TIN' => sprintf('0%07d', 2310450 + $i * 1371), 'Name' => $name, 'Address' => 'Երևան'], self::CUSTOMERS, array_keys(self::CUSTOMERS)),
            default => null,
        };
    }

    // A steady pseudo-random number in [0, 1) for a key (the same every time).
    private static function r(string $key): float
    {
        return (crc32($key) % 10000) / 10000;
    }

    // Sales of one store on one day: weekday pattern, season, slow growth.
    private static function daySales(CarbonImmutable $day, int $store): float
    {
        $week = [0.82, 0.9, 0.95, 0.98, 1.18, 1.3, 1.0][$day->dayOfWeekIso - 1];
        $season = [0.82, 0.86, 0.95, 0.97, 1.0, 0.98, 0.94, 0.93, 1.0, 1.03, 1.06, 1.32][$day->month - 1];
        $growth = 1 + ($day->year * 12 + $day->month - 2026 * 12) * 0.012;

        return 620_000 * self::STORE_WEIGHT[$store] * $week * $season * $growth * (0.88 + self::r($day->toDateString().$store) * 0.24);
    }

    private static function documents(bool $orders): array
    {
        $docs = [];
        foreach (range(0, 5) as $i) {
            $items = [];
            foreach (range(0, 3 + $i % 3) as $k) {
                $item = self::ITEMS[($i * 3 + $k) % count(self::ITEMS)];
                $items[] = ['ItemID' => $item[0], 'Barcode' => $item[1], 'Name' => $item[2], 'Articul' => $item[0], 'Quantity' => 4 + ($i * 7 + $k * 5) % 30, 'ItemAddress' => 'Դարակ '.chr(65 + $k).'-'.($i + 1)];
            }
            $docs[] = [
                'Number' => ($orders ? 'ԵԼ-' : 'ՄՏ-').str_pad((string) (1040 - $i), 6, '0', STR_PAD_LEFT),
                'Date' => CarbonImmutable::today()->subDays(intdiv($i, 2))->format('Y-m-d\T10:00:00'),
                'ClientName' => $orders ? self::CUSTOMERS[$i % count(self::CUSTOMERS)] : self::SUPPLIERS[$i % count(self::SUPPLIERS)][1],
                'ClientID' => 'DEMO-'.($i + 1),
                'Items' => $items,
            ];
        }

        return ['Documents' => $docs];
    }

    private static function priceCheck(string $barcode): array
    {
        $item = collect(self::ITEMS)->first(fn ($i) => $i[1] === $barcode || $i[0] === $barcode)
            ?? self::ITEMS[crc32($barcode) % count(self::ITEMS)];

        return [
            'Barcode' => $barcode ?: $item[1],
            'ItemID' => $item[0],
            'ItemName' => $item[2],
            'Price' => $item[4],
            'Stock' => array_map(fn ($s, $i) => ['Warehouse' => $s, 'Stock' => (int) (5 + self::r($item[0].$s) * 60)], self::STORES, array_keys(self::STORES)),
        ];
    }

    private static function sales(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = [];
        for ($d = $from; $d <= $to && count($rows) < 4000; $d = $d->addDay()) {
            foreach (self::STORES as $s => $store) {
                $total = self::daySales($d, $s);
                // A day's store sales split between walk-in buyers and two customers.
                $parts = ['Розничный покупатель' => 0.7, self::CUSTOMERS[($d->day + $s) % 10] => 0.18, self::CUSTOMERS[($d->day * 3 + $s) % 10] => 0.12];
                foreach ($parts as $partner => $share) {
                    $rows[] = ['Период' => $d->toDateString(), 'Склад' => $store, 'Менеджер' => self::MANAGERS[($s + $d->day) % 4], 'Партнер' => $partner, 'СуммаВыручки' => round($total * $share)];
                }
            }
        }

        return ['Sales' => $rows];
    }

    private static function debts(): array
    {
        return ['Debts' => array_map(function ($name, $i) {
            $start = 1_200_000 + $i * 430_000;
            $plus = 900_000 + self::r($name) * 2_000_000;
            $minus = $plus * (0.7 + self::r($name.'p') * 0.5);

            return ['Менеджер' => self::MANAGERS[$i % 4], 'Партнер' => $name, 'ОбъектРасчетов' => 'Պայմանագիր №'.(100 + $i), 'Валюта' => 'AMD',
                'НачальныйОстаток' => $start, 'Увеличение' => round($plus), 'Уменьшение' => round($minus), 'КонечныйОстаток' => round($start + $plus - $minus)];
        }, self::CUSTOMERS, array_keys(self::CUSTOMERS))];
    }

    private static function monthSales(CarbonImmutable $day): float
    {
        $sum = 0;
        for ($d = $day->startOfMonth(); $d <= $day; $d = $d->addDay()) {
            foreach (self::STORES as $s => $_) {
                $sum += self::daySales($d, $s);
            }
        }

        return $sum;
    }

    private static function dashboard(CarbonImmutable $day): array
    {
        $byDay = [];
        for ($d = $day->startOfMonth(); $d <= $day; $d = $d->addDay()) {
            $byDay[] = ['Период' => $d->toDateString(), 'Сумма' => round(array_sum(array_map(fn ($s) => self::daySales($d, $s), array_keys(self::STORES))))];
        }
        $month = array_sum(array_column($byDay, 'Сумма'));
        $prevEnd = $day->subMonthNoOverflow();

        return [
            'Date' => $day->toDateString(),
            'SalesToday' => end($byDay)['Сумма'] ?? 0,
            'SalesMonth' => $month,
            'SalesPrevMonth' => round(self::monthSales($prevEnd)),
            'DebtsTotal' => 48_600_000,
            'DebtsOverdue' => 7_705_000,
            'SalesByDay' => $byDay,
            'TopItems' => array_map(fn ($i, $k) => ['Номенклатура' => $i[2], 'Сумма' => round($month * (0.09 - $k * 0.007))], array_slice(self::ITEMS, 0, 8), range(0, 7)),
            'TopPartners' => array_map(fn ($c, $k) => ['Партнер' => $c, 'Сумма' => round($month * (0.05 - $k * 0.004))], array_slice(self::CUSTOMERS, 0, 8), range(0, 7)),
        ];
    }

    private static function frozen(CarbonImmutable $day, int $days): array
    {
        $stock = [];
        foreach (range(1, 30) as $i) {
            $idle = $days + (int) (self::r("f$i") * 200);
            $stock[] = ['Номенклатура' => 'Ապրանք '.str_pad((string) $i, 3, '0', STR_PAD_LEFT), 'Склад' => self::STORES[$i % 5],
                'Остаток' => 3 + (int) (self::r("q$i") * 40), 'Себестоимость' => round(60_000 + self::r("c$i") * 380_000),
                'ДатаПоследнейПродажи' => $idle > 365 ? '' : $day->subDays($idle)->toDateString()];
        }

        return ['Date' => $day->toDateString(), 'Days' => $days, 'Stock' => $stock];
    }

    private static function abc(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $total = 0;
        for ($d = $from; $d <= $to && $d->diffInDays($from) < 400; $d = $d->addDay()) {
            foreach (self::STORES as $s => $_) {
                $total += self::daySales($d, $s);
            }
        }
        $weights = array_map(fn ($k) => 1 / (1 + $k * 0.45), array_keys(self::ITEMS));
        $sum = array_sum($weights);

        return ['Items' => array_map(fn ($i, $k) => [
            'Номенклатура' => $i[2],
            'Количество' => round($total * $weights[$k] / $sum / $i[4]),
            'СуммаВыручки' => round($total * $weights[$k] / $sum),
            'Себестоимость' => round($total * $weights[$k] / $sum * ($k === 8 ? 1.06 : $i[5])),
        ], self::ITEMS, array_keys(self::ITEMS))];
    }

    private static function overdue(CarbonImmutable $day): array
    {
        $rows = [];
        foreach (self::CUSTOMERS as $i => $name) {
            foreach ([-60, -25, -8, 6, 19, 33] as $k => $shift) {
                if (($i + $k) % 3 === 0) {
                    continue;
                }
                $rows[] = ['Менеджер' => self::MANAGERS[$i % 4], 'Партнер' => $name, 'ОбъектРасчетов' => 'Պայմանագիր №'.(100 + $i), 'Валюта' => 'AMD',
                    'Долг' => round(300_000 + self::r("$name$k") * 1_900_000), 'ДатаПогашения' => $day->addDays($shift - $i)->toDateString()];
            }
        }

        return ['Date' => $day->toDateString(), 'Debts' => $rows];
    }

    private static function salesMonthly(CarbonImmutable $from, CarbonImmutable $to, string $group, string $partner): array
    {
        $rows = [];
        for ($m = $from->startOfMonth(); $m <= $to; $m = $m->addMonth()) {
            $end = $m->endOfMonth()->min($to);
            foreach (self::STORES as $s => $store) {
                $total = 0;
                for ($d = $m; $d <= $end; $d = $d->addDay()) {
                    $total += self::daySales($d, $s);
                }
                $month = $m->format('Y-m');
                if ($group === '') {
                    $rows[] = ['Месяц' => $month, 'Склад' => $store, 'Сумма' => round($total)];
                } elseif ($group === 'Manager') {
                    foreach (self::MANAGERS as $k => $manager) {
                        $rows[] = ['Месяц' => $month, 'Склад' => $store, 'Менеджер' => $manager, 'Партнер' => self::CUSTOMERS[($k + $s) % 10], 'Сумма' => round($total * [0.34, 0.28, 0.22, 0.16][$k])];
                    }
                } elseif ($group === 'Partner') {
                    $rows[] = ['Месяц' => $month, 'Склад' => $store, 'Партнер' => 'Розничный покупатель', 'Сумма' => round($total * 0.62)];
                    foreach (array_slice(self::CUSTOMERS, 0, 8) as $k => $customer) {
                        $rows[] = ['Месяц' => $month, 'Склад' => $store, 'Партнер' => $customer, 'Сумма' => round($total * 0.38 / 8 * (0.7 + self::r("$month$customer") * 0.6))];
                    }
                } else {
                    // Item, or one partner's items
                    $share = $group === 'PartnerItem' ? 0.05 : 1.0;
                    foreach (self::ITEMS as $k => $item) {
                        $rows[] = ['Месяц' => $month, 'Склад' => $store, 'Партнер' => $partner ?: null, 'Номенклатура' => $item[2], 'Сумма' => round($total * $share / (1 + $k * 0.45) / 4.2 * (0.85 + self::r($month.$item[0]) * 0.3))];
                    }
                }
            }
        }

        return ['Sales' => $rows];
    }

    private static function retailPlan(CarbonImmutable $day): array
    {
        $stores = [];
        foreach (self::STORES as $s => $store) {
            $sales = 0;
            for ($d = $day->startOfMonth(); $d <= $day; $d = $d->addDay()) {
                $sales += self::daySales($d, $s);
            }
            $monthPace = $sales / $day->day * $day->daysInMonth;
            $stores[] = ['Магазин' => $store, 'Продажи' => round($sales), 'План' => round($monthPace / [0.97, 1.06, 1.01, 0.84, 1.1][$s], -3)];
        }

        return ['Date' => $day->toDateString(), 'Stores' => $stores, 'ErrorMessage' => '200'];
    }

    private static function retailSuppliers(CarbonImmutable $day, int $days): array
    {
        $deliveries = [];
        $items = [];
        foreach (self::SUPPLIERS as $k => [$code, $name]) {
            $every = [7, 10, 5, 14, 21][$k];
            for ($d = $day->subDays($days - 1 + $k); $d <= $day; $d = $d->addDays($every)) {
                $deliveries[] = ['Поставщик' => $name, 'Дата' => $d->toDateString(), 'Сумма' => round(1_200_000 + self::r($name.$d) * 3_000_000), 'Документ' => 'ՄՏ-'.substr((string) crc32($name.$d), 0, 5)];
            }
            foreach (self::ITEMS as $item) {
                if ($item[6] === $k) {
                    $items[] = ['Поставщик' => $name, 'Номенклатура' => $item[2], 'Количество' => 80 + (int) (self::r($item[0]) * 400), 'Сумма' => round((80 + self::r($item[0]) * 400) * $item[4] * $item[5])];
                }
            }
        }

        return ['Date' => $day->toDateString(), 'Days' => $days, 'Deliveries' => $deliveries, 'Items' => $items, 'ErrorMessage' => '200'];
    }

    private static function supplierOrder(string $code, int $days): array
    {
        $index = collect(self::SUPPLIERS)->search(fn ($s) => $s[0] === $code);
        if ($index === false) {
            return ['Supplier' => $code, 'Days' => $days, 'Items' => [], 'ErrorMessage' => 'Supplier not found'];
        }
        $rows = [];
        foreach (self::ITEMS as $item) {
            if ($item[6] !== $index) {
                continue;
            }
            $perDay = 2 + self::r($item[0].'d') * 25;
            $rows[] = ['Code' => $item[0], 'Article' => 'A'.substr($item[1], -5), 'Name' => $item[2], 'Unit' => $item[3],
                'Stock' => (int) ($perDay * (1 + self::r($item[0].'s') * 12)), 'Sold' => round($perDay * $days), 'MinQty' => $item[4] > 2000 ? 5 : 20,
                'Pack' => $item[3] === 'հատ' ? 12 : 0, 'Ordered' => self::r($item[0].'o') > 0.7 ? 24 : 0, 'Price' => round($item[4] * $item[5]),
                'LastDate' => CarbonImmutable::today()->subDays(3 + (int) (self::r($item[0].'l') * 20))->toDateString()];
        }

        return ['Supplier' => $code, 'Days' => $days, 'Items' => $rows, 'ErrorMessage' => '200'];
    }

    private static function stock(string $codes): array
    {
        return array_values(array_filter(array_map(function ($code) {
            $item = collect(self::ITEMS)->first(fn ($i) => $i[0] === $code);

            return $item ? ['Code' => $code, 'Stock' => 10 + (int) (self::r($code.'st') * 90), 'Unit' => $item[3], 'ClassifierCode' => '2106'] : null;
        }, array_filter(array_map('trim', explode(',', $codes))))));
    }
}
