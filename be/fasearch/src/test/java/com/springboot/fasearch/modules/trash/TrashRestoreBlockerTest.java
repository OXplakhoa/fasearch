package com.springboot.fasearch.modules.trash;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.exception.RestoreBlocker;
import com.springboot.fasearch.modules.trash.repository.TrashRepository;
import com.springboot.fasearch.modules.trash.service.impl.TrashServiceImpl;

/** A refused restore names the exact record that blocks it, so the screen can link to it. */
@ExtendWith(MockitoExtension.class)
class TrashRestoreBlockerTest {

    @Mock private TrashRepository trashRepository;
    @InjectMocks private TrashServiceImpl service;

    @Test
    void variantWithTrashedProductPointsAtThatProduct() {
        when(trashRepository.countDeletedVariant(7L)).thenReturn(1L);
        when(trashRepository.countDeletedProductOfVariant(7L)).thenReturn(1L);
        when(trashRepository.findProductIdOfVariant(7L)).thenReturn(Optional.of(42L));

        AppException refused = assertThrows(AppException.class, () -> service.restoreVariant(7L));

        assertEquals(ErrorCode.RESTORE_BLOCKED, refused.getErrorCode());
        assertEquals(new RestoreBlocker("PRODUCT", 42L, true, null), refused.getBlocker());
        verify(trashRepository, never()).restoreVariant(7L);
    }

    @Test
    void variantBarcodeAndSiblingConflictsNameTheOtherSku() {
        when(trashRepository.countDeletedVariant(7L)).thenReturn(1L);
        when(trashRepository.countVariantBarcodeConflicts(7L)).thenReturn(1L);
        when(trashRepository.findVariantBarcodeConflictId(7L)).thenReturn(Optional.of(99L));
        when(trashRepository.findProductIdOfVariant(99L)).thenReturn(Optional.of(12L));

        AppException refused = assertThrows(AppException.class, () -> service.restoreVariant(7L));

        assertEquals(ErrorCode.RESTORE_CONFLICT, refused.getErrorCode());
        assertEquals(new RestoreBlocker("VARIANT", 99L, false, 12L), refused.getBlocker());
    }

    @Test
    void customerBlockedByTrashedAccountPointsAtTheAccount() {
        when(trashRepository.countDeletedCustomer(3L)).thenReturn(1L);
        when(trashRepository.countDeletedAccountOfCustomer(3L)).thenReturn(1L);
        when(trashRepository.findAccountIdOfCustomer(3L)).thenReturn(Optional.of(18L));

        AppException refused = assertThrows(AppException.class, () -> service.restoreCustomer(3L));

        assertEquals(new RestoreBlocker("ACCOUNT", 18L, true, null), refused.getBlocker());
    }

    @Test
    void accountWithLiveEmployeeProfilePointsAtTheEmployeeBeforeAnyCustomer() {
        when(trashRepository.countDeletedAccount(18L)).thenReturn(1L);
        when(trashRepository.countLiveEmployeeProfilesForAccount(18L)).thenReturn(1L);
        when(trashRepository.findLiveEmployeeIdForAccount(18L)).thenReturn(Optional.of(5L));

        AppException refused = assertThrows(AppException.class, () -> service.restoreAccount(18L));

        assertEquals(new RestoreBlocker("EMPLOYEE", 5L, false, null), refused.getBlocker());
    }

    @Test
    void accountWithOnlyACustomerProfilePointsAtTheCustomer() {
        when(trashRepository.countDeletedAccount(18L)).thenReturn(1L);
        when(trashRepository.countLiveCustomerProfilesForAccount(18L)).thenReturn(1L);
        when(trashRepository.findLiveEmployeeIdForAccount(18L)).thenReturn(Optional.empty());
        when(trashRepository.findLiveCustomerIdForAccount(18L)).thenReturn(Optional.of(77L));

        AppException refused = assertThrows(AppException.class, () -> service.restoreAccount(18L));

        assertEquals(new RestoreBlocker("CUSTOMER", 77L, false, null), refused.getBlocker());
    }

    @Test
    void conflictWithoutAResolvableRecordCarriesNoBlocker() {
        when(trashRepository.countDeletedCategory(4L)).thenReturn(1L);
        when(trashRepository.countCategoryNameConflicts(4L)).thenReturn(1L);
        when(trashRepository.findCategoryNameConflictId(4L)).thenReturn(Optional.empty());

        AppException refused = assertThrows(AppException.class, () -> service.restoreCategory(4L));

        assertEquals(ErrorCode.RESTORE_CONFLICT, refused.getErrorCode());
        assertNull(refused.getBlocker());
    }

    @Test
    void errorEnvelopeCarriesTheBlockerAndStaysAbsentOtherwise() {
        var handler = new com.springboot.fasearch.exception.GlobalExceptionHandler();
        var withBlocker = handler.handleAppException(new AppException(ErrorCode.RESTORE_BLOCKED, "x",
                new RestoreBlocker("PRODUCT", 42L, true, null)));
        assertEquals(new RestoreBlocker("PRODUCT", 42L, true, null), withBlocker.getBody().getBlocker());
        assertEquals(409, withBlocker.getStatusCode().value());
        assertNull(handler.handleAppException(new AppException(ErrorCode.RESTORE_CONFLICT, "x")).getBody().getBlocker());
    }
}
