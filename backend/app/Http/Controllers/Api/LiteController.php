<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\EhdmReceipt;
use App\Models\LiteProduct;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * "Flexit Lite": a shop without 1C. Its own product list (entered by hand)
 * and the receipts printed on its physical cash register (ՀԴՄ) by the
 * Android app. Printing itself goes through EhdmController::device and
 * storeDevice.
 */
class LiteController extends Controller
{
    private function products(Request $request): Builder
    {
        return LiteProduct::query()->where('owner', $request->user()->liteOwner());
    }

    private function receipts(Request $request): Builder
    {
        $user = $request->user();

        return EhdmReceipt::query()
            ->where('mode', 'device')
            ->when(
                $user->db_entry_id,
                fn (Builder $q) => $q->where('db_entry_id', $user->db_entry_id),
                fn (Builder $q) => $q->whereNull('db_entry_id')->where('user_id', $user->id),
            );
    }

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'products' => $this->products($request)->orderBy('name')->get(),
            'device' => $user->hasHdmDevice() ? ['ip' => $user->hdm_ip, 'port' => (int) ($user->hdm_port ?: 0)] : null,
        ]);
    }

    private function validated(Request $request, ?LiteProduct $product = null): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:50'],
            'atg' => ['required', 'string', 'regex:/^\d{2,}[\d.]*$/', 'max:20'],
            'unit' => ['required', 'string', 'max:20'],
            'price' => ['required', 'numeric', 'gt:0', 'decimal:0,2'],
            'barcode' => ['nullable', 'string', 'max:64'],
            'code' => ['nullable', 'string', 'max:50'],
        ]);
        $data['name'] = trim($data['name']);
        $data['barcode'] = filled($data['barcode'] ?? null) ? trim($data['barcode']) : null;

        if ($data['barcode'] !== null && $this->products($request)
            ->where('barcode', $data['barcode'])
            ->when($product, fn (Builder $q) => $q->whereKeyNot($product->id))
            ->exists()) {
            abort(response()->json(['message' => 'Այս շտրիխկոդով ապրանք արդեն կա'], Response::HTTP_UNPROCESSABLE_ENTITY));
        }

        return $data;
    }

    private function own(Request $request, LiteProduct $product): void
    {
        if ($product->owner !== $request->user()->liteOwner()) {
            abort(Response::HTTP_NOT_FOUND);
        }
    }

    public function store(Request $request): JsonResponse
    {
        $product = LiteProduct::create($this->validated($request) + ['owner' => $request->user()->liteOwner()]);

        return response()->json($product, Response::HTTP_CREATED);
    }

    public function update(Request $request, LiteProduct $product): JsonResponse
    {
        $this->own($request, $product);
        $product->update($this->validated($request, $product));

        return response()->json($product);
    }

    public function destroy(Request $request, LiteProduct $product): JsonResponse
    {
        $this->own($request, $product);
        $product->delete();

        return response()->json(['ok' => true]);
    }

    private function withReturned(Builder $query): Builder
    {
        return $query->withSum(['returns as returned_total' => fn ($q) => $q->where('status', EhdmReceipt::STATUS_OK)], 'total');
    }

    private function ownReceipt(Request $request, EhdmReceipt $receipt): void
    {
        if (! $this->receipts($request)->whereKey($receipt->id)->exists()) {
            abort(Response::HTTP_NOT_FOUND);
        }
    }

    public function receiptsIndex(Request $request, EhdmController $ehdm): JsonResponse
    {
        $receipts = $this->withReturned($this->receipts($request))->with('user:id,name')->latest('id')->limit(300)->get();

        return response()->json($receipts->map(fn (EhdmReceipt $r) => $ehdm->present($r))->values());
    }

    public function receiptsShow(Request $request, EhdmReceipt $receipt, EhdmController $ehdm): JsonResponse
    {
        $this->ownReceipt($request, $receipt);
        $receipt->loadSum(['returns as returned_total' => fn ($q) => $q->where('status', EhdmReceipt::STATUS_OK)], 'total');

        return response()->json($ehdm->present($receipt->load('user', 'returnOf'), true));
    }

    /**
     * Records a return receipt the phone printed on the register for some
     * rows of a sale receipt (or the register's refusal).
     */
    public function storeReturn(Request $request, EhdmReceipt $receipt, EhdmController $ehdm): JsonResponse
    {
        $this->ownReceipt($request, $receipt);
        if ($receipt->type !== EhdmReceipt::TYPE_SALE || $receipt->status !== EhdmReceipt::STATUS_OK) {
            return response()->json(['message' => 'Only a printed sale receipt can be returned'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }
        $returned = (float) $receipt->returns()->where('status', EhdmReceipt::STATUS_OK)->sum('total');
        if ((float) $request->input('total') > (float) $receipt->total - $returned + 0.01 && blank($request->input('error'))) {
            return response()->json(['message' => 'The return is more than what is left of the receipt'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return $ehdm->storeDeviceReceipt($request, $receipt);
    }
}
