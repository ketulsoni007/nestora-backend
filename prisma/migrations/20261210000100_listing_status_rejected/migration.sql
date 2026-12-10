-- Agent listings the admin sent back, with rejection_reason explaining why.
ALTER TYPE "ListingStatus" ADD VALUE 'rejected' AFTER 'pending_review';
